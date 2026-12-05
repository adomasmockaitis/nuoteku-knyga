"""Übernimmt content_plain/layout/pNNN.json in content_plain/pages/pNNN.json und
normiert den Satzspiegel, damit alle Seiten dieselben Ränder haben.
Textbreite = Fließtextblöcke (body/list/caption) links..rechts -> TEXT_L..TEXT_R,
Kopfzeile oben -> HEAD_Y, Fußzeile unten -> FOOT_B. Alle Blöcke werden mit derselben
linearen Abbildung verschoben/skaliert (Proportionen innerhalb der Seite bleiben).
uv run tools/extract/apply_layout.py 40 41 42"""
import json, sys, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
TEXT_L, TEXT_R = 0.095, 0.905   # Satzspiegel horizontal (symmetrisch, Buchmitte)
HEAD_Y, FOOT_B = 0.050, 0.955   # Oberkante Kopfzeile, Unterkante Fußzeile
R = lambda v: round(v, 4)

def run(n):
    pp = ROOT / f"content_plain/pages/p{n:03d}.json"; lp = ROOT / f"content_plain/layout/p{n:03d}.json"
    page = json.loads(pp.read_text(encoding="utf-8")); lay = json.loads(lp.read_text(encoding="utf-8"))["blocks"]
    blocks = {b["id"]: b for b in page["blocks"]}
    missing = set(blocks) - set(lay)
    if missing: raise SystemExit(f"p{n}: Layout fehlt für {sorted(missing)}")
    txt = [lay[i]["bbox"] for i, b in blocks.items() if b.get("role") in ("body", "list", "caption")]
    xl = min(b["x"] for b in txt); xr = max(b["x"] + b["w"] for b in txt)
    yt = min(l["bbox"]["y"] for l in lay.values()); yb = max(l["bbox"]["y"] + l["bbox"]["h"] for l in lay.values())
    sx = (TEXT_R - TEXT_L) / (xr - xl); sy = (FOOT_B - HEAD_Y) / (yb - yt)
    fx = lambda x: TEXT_L + (x - xl) * sx; fy = lambda y: HEAD_Y + (y - yt) * sy
    box = lambda b: {"x": R(max(0, fx(b["x"]))), "y": R(max(0, fy(b["y"]))), "w": R(b["w"] * sx), "h": R(b["h"] * sy)}
    for bid, b in blocks.items():
        L = lay[bid]; b["bbox"] = box(L["bbox"])
        if b["type"] == "image":
            b["crop"] = {k: R(v) for k, v in L.get("crop", L["bbox"]).items()}  # crop bleibt in Bildkoordinaten der entzerrten Seite
            # Blockbox exakt auf die Proportionen des Ausschnitts bringen (sonst Letterboxing
            # und die Label-Overlays sitzen versetzt). Breite und Mitte bleiben.
            c = b["crop"]; bb = b["bbox"]; cy = bb["y"] + bb["h"] / 2
            bb["h"] = R(bb["w"] * c["h"] / c["w"]); bb["y"] = R(max(0, cy - bb["h"] / 2))
            labs = L.get("labels", {})
            for lab in b.get("labels", []):
                if lab["id"] in labs: lab["bbox"] = {k: R(v) for k, v in labs[lab["id"]].items()}
    # Einzeilige Elemente großzügig breit machen (gemessene Boxen sind oft zu knapp -> Umbruch)
    for b in blocks.values():
        role, bb = b.get("role"), b["bbox"]
        if role == "runningHead":
            w = 0.12 if len(b["paragraphs"][0]["sentences"][0]["de"]) <= 5 else 0.5
            if b.get("align") == "right": bb["x"] = R(bb["x"] + bb["w"] - w)
            bb["w"] = w
        elif role == "pageNumber":
            if b.get("align") == "right": bb["x"] = R(bb["x"] + bb["w"] - 0.06)
            bb["w"] = 0.06
        elif role == "caption":
            bb["w"] = R(TEXT_R - bb["x"])
        elif role in ("heading", "subheading", "chapterTitle") and bb["x"] < 0.5:
            # LT-Überschriften sind länger als DE -> sonst Umbruch und Überlappung
            bb["w"] = R(max(bb["w"], TEXT_R - bb["x"]))
    page.setdefault("meta", {})["notes"] = (page["meta"].get("notes", "") + f" | Layout normiert (sx={sx:.3f}, sy={sy:.3f})").strip(" |")
    pp.write_text(json.dumps(page, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"p{n:03d}: Layout übernommen, sx={sx:.3f} sy={sy:.3f}")

for a in sys.argv[1:]: run(int(a))
