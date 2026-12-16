"""Offline account isolation, pause and failure checks."""
import asyncio
from pathlib import Path
import tempfile
import sys
import uuid
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from accounts import Worker
from storage import History


class Fake:
    def __init__(self, value):
        self.value=value
        self.opened=False
        self.sent=[]
    async def open(self):
        self.opened=True
    async def close(self):
        self.opened=False
    def alive(self):
        return self.opened
    async def identity(self):
        return self.value
    async def sign_in(self):
        self.value=b'first'
        return self.value
    async def generate(self,db,body,cancel):
        self.sent.append(body.id)
        db.save(body.id,"","error","Codex просит повторно войти в аккаунт.")


async def test(root):
    db=History(root/"test.db")
    lock=asyncio.Lock()
    async def start(label,value):
        db.write("INSERT INTO profiles(id,label,mode) VALUES(?,?,'auto')",label,label)
        worker=Worker({"id":label,"label":label},db,value,Fake,lock)
        await worker.connect(False)
        return worker
    a=await start("a",b"first")
    dup=await start("dup",b"first")
    b=await start("b",b"second")
    assert a.enabled and b.enabled and not dup.enabled and not dup.client.alive()
    def enqueue():
        item=SimpleNamespace(chat=str(uuid.uuid4()),id=str(uuid.uuid4()),prompt="Test")
        return db.enqueue(item,{"a","b"})
    first,second,third=enqueue(),enqueue(),enqueue()
    await a.process_one(db.take("a"))
    assert not a.enabled and a.renew_login and a.client.sent==[first["id"]]
    assert db.turn(third["id"])["state"]=="error"
    assert db.turn(second["id"])["state"]=="queued" and not b.client.sent
    await a.connect(True)
    assert a.enabled and not a.renew_login and a.client.sent==[first["id"]]
    await b.action("pause")
    assert not b.enabled and db.turn(second["id"])["state"]=="error"
    b.client.value=b"third"
    await b.connect(False)
    assert not b.enabled
    await asyncio.gather(a.close(),b.close(),dup.close())
    db.db.close()
    print("PASS duplicate prevention, renewed authentication, pause, original identity and no reassign")


with tempfile.TemporaryDirectory() as temp:
    asyncio.run(test(Path(temp)))
