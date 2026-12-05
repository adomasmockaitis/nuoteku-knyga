"""Überträgt ein geprüftes Glossar auf alle Seiten.

1. Übernimmt <review.json> ({id: {lt, confidence, note?}}) in content_plain/glossary.json.
2. Setzt in allen Seiten ltGloss/deGloss der Terms auf den Glossar-Stand.
3. Prüft, ob die markierte LT-Stelle im Satz zur Glossar-Übersetzung passt (Wortstämme,
   litauische Endungen werden ignoriert). Abweichungen landen in <mismatch.json>
   [{page, sentence, id, ltGloss, ltSpanText}], damit die Sätze gezielt angepasst werden können.

uv run tools/extract/apply_glossary.py [review.json] [mismatch.json] [--dry]
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGES = ROOT / "content_plain/pages"
GLOSS = ROOT / "content_plain/glossary.json"


def utf16_slice(s: str, a: int, b: int) -> str:
    enc = s.encode("utf-16-le")
    return enc[a * 2:b * 2].decode("utf-16-le", errors="replace")


def stems(text: str) -> list[str]:
    words = re.findall(r"[\wąčęėįšųūž]+", text.lower())
    return [w[:max(3, min(5, len(w) - 2))] for w in words if len(w) > 2]


def matches(gloss: str, span: str) -> bool:
    gs, ss = stems(gloss), stems(span)
    if not gs:
        return True
    hit = sum(1 for g in gs if any(s.startswith(g) or g.startswith(s) for s in ss))
    return hit >= max(1, round(len(gs) * 0.6))


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dry = "--dry" in sys.argv
    gloss = json.loads(GLOSS.read_text(encoding="utf-8"))
    changed = 0
    if args:
        review = json.loads(Path(args[0]).read_text(encoding="utf-8"))
        for gid, r in review.items():
            if gid in gloss and isinstance(r, dict) and r.get("lt"):
                e = gloss[gid]
                if e.get("lt") != r["lt"]:
                    e.setdefault("ltAlt", [])
                    if e.get("lt") and e["lt"] not in e["ltAlt"]:
                        e["ltAlt"].append(e["lt"])
                    e["lt"] = r["lt"]
                    changed += 1
                if "confidence" in r:
                    e["confidence"] = r["confidence"]
                if r.get("note"):
                    e["note"] = r["note"]
                e["reviewed"] = "agy-gemini"
    mismatch = []
    for p in sorted(PAGES.glob("p*.json")):
        page = json.loads(p.read_text(encoding="utf-8"))
        for b in page["blocks"]:
            for para in b.get("paragraphs", []):
                for s in para["sentences"]:
                    for t in s.get("terms", []):
                        g = gloss.get(t.get("glossaryId"))
                        if not g:
                            continue
                        t["deGloss"], t["ltGloss"] = g["de"], g["lt"]
                        if "lt" in t and s.get("lt"):
                            span = utf16_slice(s["lt"], *t["lt"])
                            if not matches(g["lt"], span):
                                mismatch.append({"page": p.stem, "sentence": s["id"], "id": t["glossaryId"],
                                                 "ltGloss": g["lt"], "ltSpanText": span})
        if not dry:
            p.write_text(json.dumps(page, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if not dry:
        GLOSS.write_text(json.dumps(gloss, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if len(args) > 1:
        Path(args[1]).write_text(json.dumps(mismatch, ensure_ascii=False, indent=1), encoding="utf-8")
    pages = len({m["page"] for m in mismatch})
    print(f"Glossar: {changed} Übersetzungen geändert. Abweichende LT-Stellen: {len(mismatch)} auf {pages} Seiten")


if __name__ == "__main__":
    main()
