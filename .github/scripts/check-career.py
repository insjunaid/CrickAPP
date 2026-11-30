"""Benchmark the first Career tab layout with 50 completed, offline SQLite scorebooks."""
import json
import re
import sqlite3
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET
from pathlib import Path

package = "app.pitchpro.mobile"
out = Path("android-evidence/career")
out.mkdir(parents=True, exist_ok=True)
fixture = json.loads(Path("packages/engine/test/fixtures/gully-six-overs.json").read_text())

def uid(n):
    return f"01800000-0000-7000-8000-{n:012x}"

def seed(path):
    db = sqlite3.connect(path)
    migrations = json.loads(Path("apps/mobile/src/db/migrations/bundled.json").read_text())
    for migration in migrations:
        db.executescript(migration)
    db.execute(f"pragma user_version={len(migrations)}")
    cfg = fixture["config"]
    device = fixture["events"][0]["deviceId"]
    for t in cfg["teams"]:
        team = t["teamId"]
        db.execute("insert into teams(id,name,short_name,color,created_at,updated_at,version,device_id) values(?,?,?,'#465D74',1,1,1,?)",
                   (team,fixture["names"][team],fixture["names"][team][:4],device))
        for p in t["squad"]:
            player = p["playerId"]
            db.execute("insert or ignore into players(id,name,avatar_color,created_at,updated_at,version,device_id) values(?,?,'#465D74',1,1,1,?)",
                       (player,fixture["names"][player],device))
    for day in range(50):
        match = uid(10000+day)
        date = 1668300000000+day*86400000
        db.execute("insert into matches(id,title,config_json,started_at,completed_at,created_at,updated_at,version,device_id) values(?,?,?,?,?,?,?,1,?)",
                   (match,"Gully final",json.dumps(dict(cfg,matchId=match)),date,date,date,date,device))
        for e in fixture["events"]:
            db.execute("insert into match_events values(?,?,?,?,?,?,?)",
                       (uid(100000+day*1000+e["seq"]),match,e["seq"],e["type"],json.dumps(e["payload"]),date+e["seq"],device))
    db.commit()
    db.close()

def adb(*args):
    return subprocess.check_output(["adb",*args],timeout=30)

def node(label):
    end=time.monotonic()+150
    while time.monotonic()<end:
        try:
            adb("shell","uiautomator","dump","/sdcard/career.xml")
            xml=adb("shell","cat","/sdcard/career.xml")
            (out/"window.xml").write_bytes(xml)
            for n in ET.fromstring(xml).iter("node"):
                if n.get("text")==label or n.get("content-desc","").split(",")[0]==label:
                    return n
        except (ET.ParseError,subprocess.SubprocessError):
            pass
        time.sleep(.4)
    raise RuntimeError("Missing career control: "+label)

def tap(label):
    x,y,r,b=map(int,re.findall(r"\d+",node(label).attrib["bounds"]))
    adb("shell","input","tap",str((x+r)//2),str((y+b)//2))

with tempfile.TemporaryDirectory() as folder:
    path=Path(folder)/"pitchpro.db"
    seed(path)
    # Seed this fresh CI emulator under the installed release app's UID.
    home="/data/user/0/"+package
    ident=adb("shell","su","0","stat","-c","%u",home).decode().strip()
    if not ident.isdigit() or int(ident)<10000: raise RuntimeError("Invalid app UID")
    adb("shell","su","0","mkdir","-p",home+"/files/SQLite")
    with path.open("rb") as source:
        subprocess.run(["adb","shell","-T",f"su 0 sh -c 'cat > {home}/files/SQLite/pitchpro.db'"],stdin=source,check=True)
    adb("shell","su","0","chown","-R",ident+":"+ident,home+"/files")
    adb("shell","su","0","restorecon","-R",home+"/files")
adb("shell","am","start","-W","-n",package+"/.MainActivity")
tap("Career")
node("900")
node("50")
(out/"profile.png").write_bytes(adb("exec-out","screencap","-p"))
ms=float(adb("exec-out","su","0","cat",home+"/cache/career-layout-ms.txt"))
(out/"timing.json").write_text(json.dumps({"matches":50,"runs":900,"tabPressToContentLayoutMs":ms}))
print(f"50-match first profile layout: {ms} ms",flush=True)
tap("Batting")
node("100")
tap("Vs")
node("600")
tap("Leaders")
node("1. C · 900")
tap("Teams")
node("Played")
if ms>=150: raise RuntimeError("Career screen exceeded 150 ms")

