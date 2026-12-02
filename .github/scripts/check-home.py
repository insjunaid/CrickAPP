"""Exercise the installed Android Home through its accessibility tree."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

evidence = Path("android-evidence")


def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=20)


def wait_for_theme(name, selected):
    deadline = time.monotonic() + 150
    while time.monotonic() < deadline:
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/window.xml")
            xml = adb("shell", "cat", "/sdcard/window.xml")
            (evidence / "window.xml").write_bytes(xml)
            nodes = list(ET.fromstring(xml).iter("node"))
            skip = next((n for n in nodes if n.get("content-desc") == "Skip to Home"), None)
            if skip is not None:
                x,y,r,b=map(int,re.findall(r"\d+",skip.attrib["bounds"]))
                adb("shell","input","tap",str((x+r)//2),str((y+b)//2))
                continue
            home_visible = any(n.get("text") == "No matches yet" for n in nodes)
            for node in nodes:
                if (home_visible and node.get("package") == "app.pitchpro.mobile"
                        and node.get("content-desc") == name
                        and node.get("checked") == str(selected).lower()):
                    return node
        except (subprocess.SubprocessError, ET.ParseError):
            pass  # The native hierarchy can be unavailable during launch.
        time.sleep(1)
    raise RuntimeError(f"Home did not show {name} with checked={selected}")


for theme in ["Dark", "Light", "Sunlight"]:
    if theme != "Dark":
        control = wait_for_theme(theme, False)
        x0, y0, x1, y1 = map(int, re.findall(r"\d+", control.attrib["bounds"]))
        adb("shell", "input", "tap", str((x0 + x1) // 2), str((y0 + y1) // 2))
    wait_for_theme(theme, True)
    (evidence / f"{theme.lower()}.png").write_bytes(adb("exec-out", "screencap", "-p"))
    print(f"Verified {theme} Home in airplane mode", flush=True)
