"""Subset local Google Fonts files for the Canvas UI. See README.md for sources."""
import base64
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
SOURCES = (
    ("Diamond", 700, "MPLUS1p-ExtraBold.ttf"),
    ("Diamond", 900, "MPLUS1p-Black.ttf"),
    ("Score", 700, "BarlowSemiCondensed-Bold.ttf"),
    ("Rally", 900, "BarlowSemiCondensed-BlackItalic.ttf"),
    ("League", 400, "DelaGothicOne-Regular.ttf"),
)


def build(folder):
    rules = []
    with TemporaryDirectory() as tmp:
        output = Path(tmp) / "display.woff"
        for family, weight, source in SOURCES:
            chars = ["--text=ぽてぽてベースボール"] if family == "League" else [
                "--text-file=" + str(ROOT / "index.html"), "--unicodes=U+0020-007E"
            ]
            subprocess.run(["pyftsubset", str(folder / source), *chars,
                            "--output-file=" + str(output), "--flavor=woff"], check=True)
            data = base64.b64encode(output.read_bytes()).decode("ascii")
            rules.append("@font-face{font-family:" + family + ";font-weight:" + str(weight)
                         + ";font-display:swap;src:url(\"data:font/woff;base64," + data
                         + "\") format(\"woff\")}\n")
    (ROOT / "assets/league/type.css").write_text("".join(rules), encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 tools/fonts.py path/to/ttf-folder")
    build(Path(sys.argv[1]))
