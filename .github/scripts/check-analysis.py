"""Exercise native analysis views and capture the exact rendered frame via adb."""
import re
import struct
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

out = Path("android-evidence/analysis")
out.mkdir(parents=True, exist_ok=True)

def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=20)

def control(label, tap=False, timeout=50):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            adb("wait-for-device")
            adb("shell", "uiautomator", "dump", "/sdcard/analysis.xml")
            xml = adb("shell", "cat", "/sdcard/analysis.xml")
            (out/"last-window.xml").write_bytes(xml)
            for n in ET.fromstring(xml).iter("node"):
                if label not in (n.get("text"), n.get("content-desc")):
                    continue
                if tap:
                    l,t,r,b = map(int,re.findall(r"\d+",n.attrib["bounds"]))
                    adb("shell","input","tap",str((l+r)//2),str((t+b)//2))
                    time.sleep(.35)
                return
        except (subprocess.SubprocessError, ET.ParseError):
            time.sleep(.5)
    raise RuntimeError(f"Timed out waiting for {label}")

def click(label):
    control(label,True)

def capture(screen,theme):
    for attempt in range(3):
        try:
            data=adb("exec-out","screencap","-p")
            if data[:8]==bytes.fromhex("89504e470d0a1a0a") and data[-8:-4]==b"IEND":
                (out/f"{screen}-{theme}.png").write_bytes(data)
                return
        except subprocess.SubprocessError:
            pass
        time.sleep(1)
    raise RuntimeError(f"No complete PNG for {screen}")

control("Start match", timeout=150)
for theme in ("sunlight","dark"):
    click(theme.title())
    click("Result · Team A vs Team B")
    control("Team A won by 12 runs")
    capture("summary",theme)
    for tab,expected in [("Scorecard","Batting"),("Overs","Over 1 · 4 runs · 0 wickets"),("Graphs","Manhattan")]:
        click(tab)
        control(expected)
        capture(tab.lower(),theme)
    for chart in ["Manhattan","Run rate","Partnerships","Extras","Phases","Wagon wheel"]:
        click(chart)
    control("No shot locations recorded for this innings.")
    click("Awards")
    control("Player of the match")
    capture("awards",theme)
    click("Share match")
    control("Share PNG")
    capture("share",theme)
    for button in ("Share PNG","Share scorecard PDF"):
        click(button)
        deadline=time.monotonic()+30
        while time.monotonic()<deadline:
            activities=adb("shell","dumpsys","activity","activities").decode(errors="replace")
            top=[line for line in activities.splitlines() if "ResumedActivity" in line or "topResumedActivity" in line]
            if any("ChooserActivity" in line or "IntentResolver" in line for line in top):
                break
            adb("shell","uiautomator","dump","/sdcard/chooser.xml")
            xml=adb("shell","cat","/sdcard/chooser.xml")
            (out/"chooser.xml").write_bytes(xml)
            if any("intentresolver" in node.get("package","").lower() or "chooser" in node.get("resource-id","").lower() for node in ET.fromstring(xml).iter("node")):
                break
            time.sleep(.25)
        else:
            raise RuntimeError("Android chooser did not open for "+button)
        adb("shell","input","keyevent","KEYCODE_BACK")
    click("Close")
    click("Home")
click("Result · Team A vs Team B")
click("Graphs")
control("Manhattan")
