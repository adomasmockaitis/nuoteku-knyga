"""Erzeugt content_plain/layout/pNNN.json direkt aus content_plain/pages/pNNN.json,
wenn die Seite bereits auf der entzerrten Seite (assets_plain/pages/pNNN_full.png)
ausgelesen wurde (Koordinaten sind dann schon Seitenkoordinaten).
Danach normiert apply_layout.py wie gewohnt.
uv run tools/extract/layout_from_page.py 1 2 3"""
import json, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]


def run(n: int) -> None:
    page = json.loads((ROOT / f"content_plain/pages/p{n:03d}.json").read_text(encoding="utf-8"))
    blocks = {}
    for b in page["blocks"]:
        entry = {"bbox": b["bbox"]}
        if b["type"] == "image":
            entry["crop"] = b.get("crop", b["bbox"])
            labels = {l["id"]: l["bbox"] for l in b.get("labels", []) if "bbox" in l}
            if labels:
                entry["labels"] = labels
        blocks[b["id"]] = entry
    out = ROOT / f"content_plain/layout/p{n:03d}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"page": n, "blocks": blocks}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"p{n:03d} layout: {len(blocks)} Blöcke")


if __name__ == "__main__":
    for a in sys.argv[1:]:
        run(int(a))
