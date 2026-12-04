"""Ersetzt Text in einem Satz und verschiebt Term-/Style-Bereiche passend.
uv run tools/extract/fix_text.py <page.json> <sentenceId> <de|lt> <alt> <neu>"""
import json, sys, pathlib
p, sid, lang, old, new = sys.argv[1:6]
path = pathlib.Path(p); d = json.loads(path.read_text(encoding="utf-8"))
u = lambda s: len(s.encode("utf-16-le")) // 2
done = False
for b in d["blocks"]:
    for para in b.get("paragraphs", []):
        for s in para["sentences"]:
            if s["id"] != sid: continue
            i = s[lang].index(old); pos = u(s[lang][:i]); delta = u(new) - u(old); end = pos + u(old)
            s[lang] = s[lang][:i] + new + s[lang][i+len(old):]
            shift = lambda sp: [sp[0] + (delta if sp[0] >= end else 0), sp[1] + (delta if sp[1] >= end or sp[1] > pos else 0)]
            for t in s.get("terms", []): t[lang] = shift(t[lang])
            for st in b.get("styles", []):
                if st.get("sentenceId") == sid and st["lang"] == lang: st["span"] = shift(st["span"])
            done = True
assert done, "Satz nicht gefunden"
path.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"); print("ok")
