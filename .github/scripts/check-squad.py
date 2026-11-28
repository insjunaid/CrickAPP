"""Use the Phase 2 guest UI on the running airplane-mode development client."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=30)

def control(label, field=False):
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/squad.xml")
            xml = adb("shell", "cat", "/sdcard/squad.xml")
            Path("android-evidence/squad.xml").write_bytes(xml)
            for n in ET.fromstring(xml).iter("node"):
                if field and n.get("class") != "android.widget.EditText":
                    continue
                desc = n.get("content-desc", "")
                if n.get("text") == label or desc == label or desc.startswith(label + ","):
                    return n
        except (subprocess.SubprocessError, ET.ParseError):
            pass
        time.sleep(0.5)
    raise RuntimeError(f"Could not locate {label}")

def tap(label, field=False):
    node = control(label, field)
    x, y, xx, yy = map(int, re.findall(r"\d+", node.attrib["bounds"]))
    adb("shell", "input", "tap", str((x+xx)//2), str((y+yy)//2))

tap("Squad")
tap("Quick add")
tap("Player names, separated by commas", True)
adb("shell", "input", "text", "Ravi,Adan")
tap("Save")
control("Edit Ravi")
control("Edit Adan")
Path("android-evidence/squad.png").write_bytes(adb("exec-out","screencap","-p"))
adb("shell","am","force-stop","app.pitchpro.mobile")
# Re-establish the dev-client transport before launching the stopped process.
subprocess.run(["bash", ".github/scripts/metro-ready.sh"], check=True)
adb("shell","am","start","-W","-a","android.intent.action.VIEW","-d","'pitchpro://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081&__expo_disable_onboarding=1&__expo_disable_fab=1&__expo_disable_auto_launch=1'","app.pitchpro.mobile")
tap("Squad")
control("Edit Ravi")
control("Edit Adan")
tap("Backup")
control("Export backup")
control("Import backup")
Path("android-evidence/backup.png").write_bytes(adb("exec-out","screencap","-p"))
print("Verified offline quick add, process restart, persisted squad and Backup screen.")
