"""One standard-IO App Server per local account, with serialized browser login."""
import asyncio
from codex_client import Problem
from storage import Conflict


class Worker:
    def __init__(self, account, db, folder, factory, login_lock):
        self.id = account["id"]
        self.label = account["label"]
        self.db = db
        self.client = factory(folder)
        self.restore = bool(account.get("resume"))
        self.login_lock = login_lock
        self.enabled = False
        self.renew_login = False
        self.state = "closed"
        self.message = ""
        self.job = None
        self.cancel = asyncio.Event()
        self.signal = asyncio.Event()
        self.process = self.activation = None

    def start(self):
        self.process = asyncio.create_task(self.run())
        if self.restore:
            self.activate(False)

    def pause(self, state="paused",message=""):
        self.enabled = False
        self.state,self.message = state,message
        self.db.write("UPDATE profiles SET resume=0 WHERE id=?", self.id)
        self.db.halt(self.id)

    async def close(self):
        tasks=[t for t in (self.activation,self.process) if t]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks,return_exceptions=True)
        await self.client.close()

    def activate(self, interactive):
        if self.activation and not self.activation.done():
            raise Problem("Дождитесь окончания входа.")
        if interactive and self.login_lock.locked():
            raise Problem("Сначала завершите вход в другом окне.")
        self.state="opening"
        self.message=""
        self.activation=asyncio.create_task(self.connect(interactive))

    def verify(self, identity):
        if not identity:
            return "Войдите в свою учётную запись ChatGPT."
        saved=self.db.one("SELECT identity FROM profiles WHERE id=?",self.id)["identity"]
        if saved and saved!=identity:
            return "Для этой истории требуется исходная учётная запись."
        if self.db.one("SELECT 1 FROM profiles WHERE identity=? AND id!=?",identity,self.id):
            return "Этот аккаунт уже добавлен. Выберите другой при входе."
        return ""

    async def connect(self, interactive):
        try:
            await self.client.open()
            ident=await self.client.identity()
            if (self.renew_login or self.verify(ident)) and interactive:
                async with self.login_lock:
                    self.state="login"
                    self.message="Завершите вход в обычном браузере. Для каждого подключения выберите отдельный аккаунт."
                    ident=await self.client.sign_in()
                    self.renew_login=False
            issue=self.verify(ident)
            if issue:
                self.pause("closed",issue)
                await self.client.close()
                return
            self.db.write("UPDATE profiles SET resume=1,identity=? WHERE id=?",ident,self.id)
            self.state,self.message="ready",""
            self.enabled=True
            self.signal.set()
        except Problem as ex:
            self.pause("closed",str(ex))
            await self.client.close()
        except Exception:
            self.pause("closed","Вход не завершён. Проверьте подключение и повторите вход.")
            await self.client.close()

    async def action(self,action):
        if self.job:
            raise Problem("Остановите активный ответ или дождитесь его завершения.")
        if action=="pause":
            if self.activation and not self.activation.done():
                self.activation.cancel()
                await asyncio.gather(self.activation,return_exceptions=True)
            self.pause()
            await self.client.close()
        elif not self.enabled:
            self.activate(True)

    def summary(self):
        totals=self.db.one("""SELECT COUNT(*) AS assigned,
            COALESCE(SUM(state='queued'),0) AS waiting FROM turns WHERE account=?""",self.id)
        return dict(id=self.id,label=self.label,state=self.state,enabled=self.enabled,
                    active=self.job and self.job["chat"],**totals,message=self.message)

    async def process_one(self,job):
        self.job=job
        self.cancel.clear()
        try:
            issue=self.verify(await self.client.identity())
            if issue:
                raise Problem(issue)
            body=self.db.prepare(job)
            await self.client.generate(self.db,body,self.cancel)
        except (Problem,Conflict) as exc:
            self.db.save(job["id"],self.db.turn(job["id"])["answer"],"error",str(exc))
        except Exception:
            self.db.save(job["id"],self.db.turn(job["id"])["answer"],"error",
                         "Ошибка процесса Codex. Запрос не повторялся.")
        finally:
            self.job=None
        row=self.db.turn(job["id"])
        if row["state"]=="error":
            self.renew_login = "повторно войти" in row["error"]
            self.pause("error",row["error"])

    async def run(self):
        while True:
            self.signal.clear()
            if self.enabled:
                if not self.client.alive():
                    self.pause("closed","Процесс Codex остановлен.")
                elif job:=self.db.take(self.id):
                    await self.process_one(job)
                    continue
            try:
                await asyncio.wait_for(self.signal.wait(),2)
            except TimeoutError:
                pass
