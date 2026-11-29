"""Verify the offline Android exports and retain the exact files for visual review."""
from pathlib import Path
import struct
import subprocess

package = "app.pitchpro.mobile"
destination = Path("android-evidence/analysis")
def app(*args):
    return subprocess.check_output(["adb", "exec-out", "run-as", package, *args],timeout=30)

roots = ["cache", "/sdcard/Android/data/"+package+"/cache"]
files = []
for root in roots:
    listing = subprocess.run(["adb", "exec-out", "run-as", package, "find",root,"-type","f"],capture_output=True,timeout=30)
    files.extend(listing.stdout.decode().splitlines())

png = next(path for path in files if path.endswith(".png") and "ReactNative-snapshot-image" in path)
pdf = next(path for path in files if path.endswith(".pdf"))
image = app("cat",png)
assert image[:8] == bytes.fromhex("89504e470d0a1a0a")
assert struct.unpack(">II",image[16:24]) == (1080,1350)
(destination/"result-card.png").write_bytes(image)
document = app("cat",pdf)
assert document.startswith(b"%PDF-")
(destination/"scorecard.pdf").write_bytes(document)
print("Verified 1080 x 1350 PNG and native PDF from the Android share flow.")
