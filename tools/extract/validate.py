"""Validiert Seiten-JSONs gegen schema/page.schema.json und prüft Term-Bereiche.
Aufruf: uv run --with jsonschema tools/extract/validate.py content_plain/pages/p040.json [...]"""
import json, sys, re, pathlib
from jsonschema import Draft202012Validator

ROOT = pathlib.Path(__file__).resolve().parents[2]
schema = json.loads((ROOT / "schema/page.schema.json").read_text(encoding="utf-8"))
V = Draft202012Validator(schema)
WORD = re.compile(r"\w", re.UNICODE)

def u16(s):  # JS-Indizes (UTF-16) -> Python-Index
    out, n = [], 0
    for ch in s:
        out.append(n); n += 2 if ord(ch) > 0xFFFF else 1
    out.append(n)
    return {v: i for i, v in enumerate(out)}

def check_span(text, span, where, errs, word_bounds=True):
    m = u16(text); a, b = span
    if a not in m or b not in m or a >= b:
        errs.append(f"{where}: Bereich {span} ungültig (Länge {len(text)})"); return
    a, b = m[a], m[b]
    if not word_bounds:
        return
    if a > 0 and WORD.match(text[a-1]) and WORD.match(text[a]):
        errs.append(f"{where}: beginnt mitten im Wort: '{text[max(0,a-5):b]}'")
    if b < len(text) and WORD.match(text[b-1]) and WORD.match(text[b]):
        errs.append(f"{where}: endet mitten im Wort: '{text[a:b+5]}'")

def main(paths):
    bad = 0
    for p in paths:
        data = json.loads(pathlib.Path(p).read_text(encoding="utf-8"))
        errs = [f"{'/'.join(map(str, e.path))}: {e.message}" for e in V.iter_errors(data)]
        sents = {}
        for b in data.get("blocks", []):
            for para in b.get("paragraphs", []):
                for s in para.get("sentences", []):
                    sents[s["id"]] = s
                    for i, t in enumerate(s.get("terms", [])):
                        check_span(s["de"], t["de"], f"{s['id']} term{i} de", errs)
                        check_span(s["lt"], t["lt"], f"{s['id']} term{i} lt", errs)
            for st in b.get("styles", []):
                s = sents.get(st.get("sentenceId"))
                if s is None:
                    errs.append(f"{b['id']} style: unbekannte sentenceId {st.get('sentenceId')}")
                else:
                    check_span(s[st["lang"]], st["span"], f"{b['id']} style {st['style']}", errs,
                               word_bounds=st["style"] not in ("sub", "sup"))
        if errs:
            bad += 1
            print(f"{p}: FEHLER ({len(errs)})"); [print("  -", e) for e in errs[:40]]
        else:
            print(f"{p}: OK")
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main(sys.argv[1:])
