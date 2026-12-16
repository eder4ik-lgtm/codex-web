"""Opt-in live test. Sends three short, synthetic messages through two accounts."""
import asyncio
import sys
import socket
import tempfile
import uuid
from pathlib import Path
import uvicorn
from playwright.async_api import async_playwright,expect

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from server import create_app
from codex_client import cli_root


async def formatting(page,get,prompt,send):
    await prompt.fill(
        "Тест отрисовки. Напиши строго в Markdown блок кода Python с функцией square(x), "
        "потом маркированный список из двух пунктов и таблицу Markdown из 45 строк. "
        "В таблице для чисел 1–45 укажи число, его квадрат и вычисление в виде 5 × 5 = 25. "
        "Не сокращай таблицу. Без других пояснений.")
    async with page.expect_response(lambda r:"/api/events/" in r.url) as ev:
        await send.click()
    assert "text/event-stream" in (await ev.value).headers["content-type"]
    await expect(page.locator("article")).to_have_count(1)
    md=page.locator(".markdown").first
    sizes=set()
    async with asyncio.timeout(150):
        while await page.locator(".writing").count():
            if await md.count():
                sizes.add(len(await md.inner_text()))
            await asyncio.sleep(.1)
    chat=(await get("chats"))[0]["id"]
    row=(await get("chats/"+chat))[0]
    print("Formatting:",row["state"],row["error"],"chars",len(row["answer"]),"partial UI lengths",len(sizes))
    assert row["state"]=="done" and len(sizes)>=2
    await expect(md.locator("pre code .hljs-keyword").first).to_be_visible()
    assert await md.locator("table tbody tr").count()>=44
    assert await md.locator("li").count()>=2
    await expect(md.locator(".snippet button")).to_have_count(1)
    await page.set_viewport_size({"width":390,"height":800})
    await asyncio.sleep(.4)
    assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    await page.set_viewport_size({"width":1340,"height":864})
    print("PASS code highlighting, copy button, Markdown list/table, mobile width and SSE increments")
    await prompt.fill("Напиши полную таблицу Markdown из 100 строк с числами от 1 до 100, их квадратами и кубами.")
    await send.click()
    await expect(page.locator("article")).to_have_count(2)
    await expect(page.locator("article").last.locator(".markdown")).to_be_visible(timeout=90000)
    await page.get_by_role("button",name="Остановить",exact=True).click()
    await expect(page.locator(".writing")).to_have_count(0,timeout=30000)
    rows=await get("chats/"+chat)
    print("Stop:",rows[-1]["state"],"partial chars",len(rows[-1]["answer"]))
    assert len(rows)==2 and rows[-1]["state"]=="stopped"
    assert rows[-1]["account"]!=row["account"] and rows[-1]["transferred"]==1
    print("PASS live cancel on second account, no duplicate")


async def run(folder):
    sock=socket.socket()
    sock.bind(("127.0.0.1",0))
    port=sock.getsockname()[1]
    key=str(uuid.uuid4())
    app=create_app(folder,key,port=port,accounts_dir=cli_root()/"accounts")
    server=uvicorn.Server(uvicorn.Config(app,access_log=False,log_level="critical",ws="none"))
    task=asyncio.create_task(server.serve(sockets=[sock]))
    try:
        while not server.started:
            if task.done():
                await task
            await asyncio.sleep(.05)
        async with async_playwright() as pw:
            driver=await pw.chromium.launch(channel="chromium",chromium_sandbox=True)
            page=await driver.new_page(viewport={"width":1340,"height":864})
            base="http://127.0.0.1:"+str(port)
            async def get(path):
                return await (await page.request.get(base+"/api/"+path,headers={"X-Relay-Key":key})).json()
            for _ in range(90):
                accounts=(await get("status"))["accounts"]
                if len(accounts)==2 and all(a["enabled"] for a in accounts):
                    break
                await asyncio.sleep(.4)
            else:
                print("Account states:",[a["state"] for a in accounts])
                raise RuntimeError("Two accounts required")
            print("PASS both CLI accounts authenticated and distinct")
            await page.goto(base+"/#"+key)
            await expect(page.locator(".status")).to_contain_text("2",timeout=12000)
            prompt=page.get_by_role("textbox",name="Сообщение")
            send=page.get_by_role("button",name="Отправить",exact=True)
            if "--format" in sys.argv:
                await formatting(page,get,prompt,send)
                await driver.close()
                return
            samples=[
                "Запомни кодовое слово ЛИПА для этой тестовой беседы. Ответь только словом ЛИПА.",
                "Какое кодовое слово из предыдущего сообщения? Напиши только его, затем пробел и цифру 7.",
                "Какую цифру я просил добавить в предыдущем сообщении? Ответь только этой цифрой."
            ]
            previous=await get("chats")
            start=0
            if previous:
                assert len(previous)==1
                rows=await get("chats/"+previous[0]["id"])
                assert [r["prompt"] for r in rows]==samples[:len(rows)]
                assert all(r["state"]=="done" and r["account"]==accounts[i%2]["id"] for i,r in enumerate(rows))
                assert "ЛИПА" in rows[0]["answer"].upper()
                await page.get_by_title(previous[0]["title"],exact=True).first.click()
                await expect(page.locator("article").first.locator(".markdown")).to_contain_text("ЛИПА",ignore_case=True)
                start=len(rows)
                print("PASS restored prior test message(s) in UI",start)
            for n,q in enumerate(samples[start:],start):
                await prompt.fill(q)
                async with page.expect_response(lambda r:"/api/events/" in r.url,timeout=20000) as ev:
                    await send.click()
                response=await ev.value
                assert response.headers["content-type"].startswith("text/event-stream")
                # The UI cancels its SSE reader on receipt of the terminal event.
                await expect(page.locator("article")).to_have_count(n+1)
                await expect(page.locator(".writing")).to_have_count(0,timeout=120000)
                chat=(await get("chats"))[0]["id"]
                rows=await get("chats/"+chat)
                row=rows[-1]
                if row["state"]!="done":
                    print("FAIL",n+1,row["state"],row["error"])
                    raise RuntimeError("No answer")
                assert len(rows)==n+1 and row["account"]==accounts[n%2]["id"]
                assert row["transferred"]==(1 if n else 0)
                assert ("ЛИПА" in row["answer"].upper() if n<2 else "7" in row["answer"])
                if n==1:
                    assert "7" in row["answer"]
                await expect(page.locator("article").last.locator(".markdown")).to_contain_text(
                    "7" if n else "ЛИПА",ignore_case=True,timeout=5000)
                print("PASS live message",n+1,"slot",1+n%2,"SSE, DOM, content, transferred",row["transferred"])
            assert rows[0]["page_path"]==rows[2]["page_path"]!=rows[1]["page_path"]
            print("PASS real thread resume")
            if len(sys.argv)>1:
                await page.screenshot(path=str(Path(sys.argv[1])/"cli-live.png"))
            await driver.close()
    finally:
        server.should_exit=True
        await task


if __name__=="__main__":
    with tempfile.TemporaryDirectory() as temp:
        asyncio.run(run(Path(temp)))
