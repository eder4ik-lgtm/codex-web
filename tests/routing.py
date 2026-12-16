"""Offline checks for long transcripts, duplicate POSTs and legacy data."""
from pathlib import Path
from types import SimpleNamespace
import sqlite3
import sys
import tempfile
import uuid

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from storage import History


def request(chat, text):
    return SimpleNamespace(chat=chat,id=str(uuid.uuid4()),prompt=text)


with tempfile.TemporaryDirectory() as root:
    path=Path(root)/"codex.sqlite3"
    old=sqlite3.connect(path)
    old.executescript("""
        CREATE TABLE profiles(id TEXT PRIMARY KEY,label TEXT,mode TEXT,last_pick INTEGER DEFAULT 0);
        CREATE TABLE chats(id TEXT PRIMARY KEY,title TEXT,remote TEXT,profile TEXT,updated INTEGER);
        CREATE TABLE turns(id TEXT PRIMARY KEY,chat TEXT,prompt TEXT,answer TEXT DEFAULT '',
                           state TEXT DEFAULT 'queued', error TEXT DEFAULT '', submitted INTEGER DEFAULT 0);
        INSERT INTO profiles VALUES('a','First','auto',1);
        INSERT INTO chats VALUES('first','Old chat','/codex/tasks/one','a',0);
        INSERT INTO turns VALUES('old','first','original','previous','done','',1);
    """)
    old.close()
    db=History(path)
    assert db.turn("old")["account"]=="a"
    assert db.turn("old")["page_path"]=="/codex/tasks/one"
    for label in ["b","c"]:
        db.write("INSERT INTO profiles(id,label,mode) VALUES(?,?,'auto')",label,label)
    connected={"a","b","c"}
    allocations=[]
    for i in range(60):
        post=request("first",f"question {i}")
        row=db.enqueue(post,connected)
        assert db.enqueue(post,connected)==row
        account=row["account"]
        allocations.append(account)
        body=db.prepare(db.take(account))
        if i==0:
            assert body.remote is None and "original" in body.prompt
        if i==2:
            assert body.remote=="/codex/tasks/one" and "original" not in body.prompt
        if i>=3:
            assert db.turn(post.id)["transferred"]==2
            assert body.prompt.count("Текущий запрос пользователя:")==1
        db.write("UPDATE turns SET submitted=1 WHERE id=?",post.id)
        db.remember(post.id,"/codex/tasks/"+account)
        db.save(post.id,"done "+str(i),"done")
    assert allocations==["b","c","a"]*20
    print("PASS migration, 60 messages on 3 accounts 20/20/20, bounded catch-up, deduplication")
    a=request("big","important")
    r=db.enqueue(a,connected)
    db.save(r["id"],"first bytes"+"a"*65000+"last bytes","done")
    b=request("big","next")
    row=db.enqueue(b,connected)
    transferred=db.prepare(db.take(row["account"])).prompt
    assert len(transferred)<60000 and "first bytes" in transferred and "last bytes" in transferred
    assert "original" not in transferred and db.turn(b.id)["omitted"]==1
    db.db.close()
    again=History(path)
    assert again.turn(b.id)["state"]=="error"
    assert again.turn("old")["answer"]=="previous"
    again.db.close()
    print("PASS separate histories, oversized reply, restart without resend")
