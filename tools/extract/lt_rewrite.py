"""LT-Sätze an das Glossar angleichen, ohne Offsets von Hand zu rechnen.

export <mismatch.json> <todo.json>
    Schreibt je betroffenem Satz: {id, de, lt, terms:[{glossaryId, deText, ltGloss, ltText}],
    styles:[{style, ltText}]}.
import <done.json>
    Erwartet je Satz: {id, lt: "<neuer Satz>", terms:[{glossaryId, ltText}], styles:[{style, ltText}]}
    ltText = die Wortform, wie sie im neuen Satz steht. Das Skript sucht sie im Satz und
    setzt die UTF-16-Spans neu. Nicht gefundene Stellen werden gemeldet, der Satz bleibt dann alt.

uv run tools/extract/lt_rewrite.py export|import …
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGES = ROOT / "content_plain/pages"


def u16(s: str, i: int) -> int:
    return len(s[:i].encode("utf-16-le")) // 2


def py_slice(s: str, a: int, b: int) -> str:
    return s.encode("utf-16-le")[a * 2:b * 2].decode("utf-16-le", errors="replace")


def all_sentences():
    for p in sorted(PAGES.glob("p*.json")):
        page = json.loads(p.read_text(encoding="utf-8"))
        yield p, page, [s for b in page["blocks"] for pa in b.get("paragraphs", []) for s in pa["sentences"]]


def export(mismatch: Path, out: Path) -> None:
    want = {m["sentence"] for m in json.loads(mismatch.read_text(encoding="utf-8"))}
    todo = []
    for _, _, ss in all_sentences():
        for s in ss:
            if s["id"] not in want:
                continue
            todo.append({
                "id": s["id"], "de": s["de"], "lt": s["lt"],
                "terms": [{"glossaryId": t["glossaryId"], "deText": py_slice(s["de"], *t["de"]),
                           "ltGloss": t.get("ltGloss"), "ltText": py_slice(s["lt"], *t["lt"])}
                          for t in s.get("terms", []) if "lt" in t],
                "styles": [{"style": st["style"], "ltText": py_slice(s["lt"], *st["span"])}
                           for st in s.get("styles", []) if st["lang"] == "lt"],
            })
    out.write_text(json.dumps(todo, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(todo)} Sätze exportiert")


def find(text: str, needle: str, used: list[tuple[int, int]]) -> tuple[int, int] | None:
    start = 0
    while True:
        i = text.find(needle, start)
        if i < 0:
            i = text.lower().find(needle.lower(), start)
        if i < 0:
            return None
        j = i + len(needle)
        if not any(a < j and i < b for a, b in used):
            return i, j
        start = i + 1


def do_import(done: Path) -> None:
    res = {d["id"]: d for d in json.loads(done.read_text(encoding="utf-8"))}
    ok = bad = 0
    for p, page, ss in all_sentences():
        dirty = False
        for s in ss:
            d = res.get(s["id"])
            if not d:
                continue
            new = d["lt"]
            used: list[tuple[int, int]] = []
            spans = {}
            fail = []
            for k, t in enumerate(d.get("terms", [])):
                hit = find(new, t["ltText"], used) if t.get("ltText") else None
                if hit:
                    used.append(hit)
                    spans[k] = hit
                else:
                    fail.append(t.get("ltText"))
            old_terms = [t for t in s.get("terms", []) if "lt" in t]
            if fail or len(d.get("terms", [])) != len(old_terms):
                print(f"  {s['id']}: nicht übernommen ({fail or 'Anzahl Terms'})")
                bad += 1
                continue
            # Terms in gleicher Reihenfolge wie exportiert zuordnen
            for k, t in enumerate(old_terms):
                a, b = spans[k]
                t["lt"] = [u16(new, a), u16(new, b)]
            new_styles = []
            sty_used: list[tuple[int, int]] = []
            lt_styles = [st for st in s.get("styles", []) if st["lang"] == "lt"]
            for st, ds in zip(lt_styles, d.get("styles", [])):
                hit = find(new, ds.get("ltText", ""), sty_used) if ds.get("ltText") else None
                if hit:
                    sty_used.append(hit)
                    st["span"] = [u16(new, hit[0]), u16(new, hit[1])]
                    new_styles.append(st)
            s["styles"] = [st for st in s.get("styles", []) if st["lang"] != "lt"] + new_styles
            s["lt"] = new
            ok += 1
            dirty = True
        if dirty:
            p.write_text(json.dumps(page, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"übernommen: {ok}, abgelehnt: {bad}")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "export":
        export(Path(sys.argv[2]), Path(sys.argv[3]))
    else:
        do_import(Path(sys.argv[2]))
