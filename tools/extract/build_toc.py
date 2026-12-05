"""Baut content_plain/toc.json aus den Inhaltsverzeichnis-Seiten (Zeilen „1.2 Titel 40“).
Gedruckte Seitenzahl = Seitenindex der App. uv run tools/extract/build_toc.py 5 6"""
import json, re, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
LINE = re.compile(r"^\s*(?:(\d+(?:\.\d+)*)\.?\s+)?(.+?)[\s.…]*?(\d{1,3})\s*$")

def entries(n):
    page = json.loads((ROOT / f"content_plain/pages/p{n:03d}.json").read_text(encoding="utf-8"))
    for b in page["blocks"]:
        if b.get("type") != "text" or b.get("role") not in ("body", "list"):
            continue
        for para in b["paragraphs"]:
            de = " ".join(s["de"] for s in para["sentences"]).strip()
            lt = " ".join(s.get("lt", "") for s in para["sentences"]).strip()
            if de.startswith(("Bild ", "Tabelle ")):
                return  # ab hier Bilderverzeichnis
            m, ml = LINE.match(de), LINE.match(lt)
            if not m:
                continue
            num, title, pg = m.groups()
            lt_title = ml.group(2) if ml else title
            label = f"{num} " if num else ""
            yield {"level": num.count(".") if num else 0, "page": int(pg),
                   "title": {"de": label + title, "lt": label + lt_title}}

out = [e for a in sys.argv[1:] for e in entries(int(a))]
(ROOT / "content_plain/toc.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(out), "Einträge")
for e in out[:60]: print(e["level"], e["page"], e["title"]["de"][:50], "|", e["title"]["lt"][:40])
