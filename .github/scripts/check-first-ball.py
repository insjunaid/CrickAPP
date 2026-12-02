"""Time a fresh offline install through the first committed delivery on a release emulator."""
import json
import re
import subprocess
import struct
import time
import xml.etree.ElementTree as ET
from pathlib import Path

package = "app.pitchpro.mobile"
evidence = Path("android-evidence/first-ball")
evidence.mkdir(parents=True, exist_ok=True)

def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=40)

def control(label, scroll=False, field=False, resume=False):
    until = time.monotonic() + 20
    while time.monotonic() < until:
        adb("shell", "uiautomator", "dump", "/sdcard/first-ball.xml")
        xml = adb("shell", "cat", "/sdcard/first-ball.xml")
        (evidence / "window.xml").write_bytes(xml)
        nodes=list(ET.fromstring(xml).iter("node"))
        # Android may recreate the Activity for a system font-size change.
        if resume:
            match=next((n for n in nodes if n.get("content-desc")=="Resume · Team A vs Team B"),None)
            if match is not None:
                x,y,r,b=map(int,re.findall(r"\d+",match.attrib["bounds"]))
                adb("shell","input","tap",str((x+r)//2),str((y+b)//2))
                continue
        for node in nodes:
            if field and node.get("class") != "android.widget.EditText":
                continue
            if label in (node.get("text"), node.get("content-desc"), node.get("resource-id","").split("/")[-1]):
                return node
        if scroll:
            adb("shell", "input", "swipe", "480", "1420", "480", "400", "220")
    raise RuntimeError("Missing control: " + label)

def tap(label, scroll=False, field=False):
    x,y,r,b = map(int,re.findall(r"\d+",control(label,scroll,field).attrib["bounds"]))
    adb("shell","input","tap",str((x+r)//2),str((y+b)//2))

def add_players(names):
    tap("Player names, separated by commas",field=True)
    adb("shell","input","text",names)
    adb("shell","input","keyevent","4")
    tap("Add players")

adb("shell","cmd","connectivity","airplane-mode","enable")
adb("shell","wm","size","1080x2400")
adb("shell","wm","density","320")
start=time.monotonic()
adb("install","apps/mobile/android/app/build/outputs/apk/release/app-release.apk")
adb("shell","am","start","-W","-n",package+"/.MainActivity")
tap("Start scoring")
tap("Next")
tap("Next",True)
long_name="AlexandriaLongSurnameForTheScorecard"
add_players(long_name+",Ben")
tap("Team B")
add_players("Mina,Dev")
tap("Next",True)
tap("Next",True)
tap("Next",True)
tap("Start innings",True)
tap("score-run-1",True)
control("1/0 (0.1)")
seconds=time.monotonic()-start
(evidence/"timing.json").write_text(json.dumps({"installToFirstBallSeconds":seconds,"score":"1/0","overs":"0.1"}))
(evidence/"score.png").write_bytes(adb("exec-out","screencap","-p"))
print(f"Offline install to first ball: {seconds:.2f}s",flush=True)
if seconds >= 90:
    raise RuntimeError("First delivery exceeded 90 seconds")

def test_EC_077_scorecard_retains_full_name():
    tap("More")
    tap("Scorecard",True)
    control(long_name+" · 1 (1)",True)
    tap("Close",True)

def test_EC_079_cancel_end_match():
    tap("More")
    tap("End match",True)
    control("Confirm abandoned match")
    tap("Close")
    control("1/0 (0.1)")

def test_EC_078_large_font_scoring_targets():
    adb("shell","settings","put","system","font_scale","1.6")
    try:
        for run in [0,1,2,3,4,6]:
            node=control("score-run-"+str(run),True,resume=True)
            x,y,r,b=map(int,re.findall(r"\d+",node.attrib["bounds"]))
            assert r-x>=128 and b-y>=128, "Scoring target below 64dp at 320dpi"
        control("Undo")
    finally:
        adb("shell","settings","put","system","font_scale","1")

def test_EC_080_live_portrait_and_home_rotation():
    control("1/0 (0.1)",resume=True)
    def wait_for_display(landscape):
        until=time.monotonic()+15
        while time.monotonic()<until:
            png=adb("exec-out","screencap","-p")
            width,height=struct.unpack(">II",png[16:24])
            if (width>height)==landscape:
                (evidence/("home-landscape.png" if landscape else "scorer-portrait.png")).write_bytes(png)
                return
            time.sleep(.3)
        raise AssertionError(f"Expected landscape={landscape}, got {width}x{height}")
    adb("shell","wm","user-rotation","lock","1")
    try:
        time.sleep(1.5)
        wait_for_display(False)
        tap("Home")
        control("Career")
        # UIAutomator restores its initial frozen display rotation on disconnect.
        # Rotate at Home and observe pixels without opening another UIAutomation session.
        adb("shell","wm","user-rotation","lock","1")
        wait_for_display(True)
        control("Career")
    finally:
        adb("shell","wm","user-rotation","lock","0")

for check in [test_EC_077_scorecard_retains_full_name,test_EC_079_cancel_end_match,test_EC_078_large_font_scoring_targets,test_EC_080_live_portrait_and_home_rotation]:
    check()
    print(check.__name__.replace("EC_","EC-"),"passed",flush=True)
