"""Sample Android frame durations while switching visible native charts."""
import csv
import json
import re
import statistics
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path

def adb(*args):
    return subprocess.check_output(["adb","shell",*args],timeout=20).decode()

package="app.pitchpro.mobile"
adb("uiautomator","dump","/sdcard/charts.xml")
nodes=list(ET.fromstring(adb("cat","/sdcard/charts.xml")).iter("node"))
positions={}
for label in ["Manhattan","Run rate","Worm"]:
    node=next(n for n in nodes if n.get("content-desc")==label)
    x,y,right,bottom=map(int,re.findall(r"\d+",node.attrib["bounds"]))
    positions[label]=[str((x+right)//2),str((y+bottom)//2)]
adb("dumpsys","gfxinfo",package,"reset")
for label in list(positions)*4:
    adb("input","tap",*positions[label])
    time.sleep(.35)
raw=adb("dumpsys","gfxinfo",package,"framestats")
out=Path("android-evidence/analysis")
(out/"chart-frames.txt").write_text(raw)
times=[]
for chunk in raw.split("---PROFILEDATA---")[1::2]:
    for frame in csv.DictReader(chunk.strip().splitlines()):
        if frame.get("Flags")=="0":
            duration=(int(frame["FrameCompleted"])-int(frame["IntendedVsync"]))/1e6
            if duration>0: times.append(duration)
if not times: raise RuntimeError("No chart frame samples")
summary={"device":"GitHub Android emulator, debug client","frames":len(times),"median_ms":round(statistics.median(times),2),"p95_ms":round(sorted(times)[int(.95*(len(times)-1))],2),"within_16_7_ms":sum(t<=1000/60 for t in times)}
(out/"chart-timing.json").write_text(json.dumps(summary,indent=2))
print(summary)
