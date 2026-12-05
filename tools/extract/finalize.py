"""Nacharbeit nach der Massen-Auslese.

1. Satzverkettung über Seitengrenzen reparieren: Endet Seite N mit continuesOn, wird
   der erste Fließtext-Satz von Seite N+1 mit continuesFrom verknüpft und umgekehrt
   (IDs werden aus den tatsächlich vorhandenen Sätzen genommen, nicht geraten).
2. Glossar: glossary_new/*.json in glossary.json zusammenführen. Bestehende Einträge
   werden nie überschrieben. Gleiche ID mit anderer LT-Übersetzung = Konflikt -> Bericht
   content_plain/glossary_conflicts.json (der höhere confidence-Wert wird übernommen,
   wenn der Begriff noch nicht in glossary.json steht).
3. Terms ohne gültige glossaryId melden.

uv run tools/extract/finalize.py [--dry]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGES = ROOT / "content_plain/pages"
GNEW = ROOT / "content_plain/glossary_new"
GLOSS = ROOT / "content_plain/glossary.json"
TEXT_ROLES = ("body", "list", "caption", "infobox", "footnote")


def load(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def save(p: Path, data) -> None:
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def sentences(page, roles=TEXT_ROLES):
    for b in page["blocks"]:
        if b.get("type") == "text" and b.get("role") in roles:
            for para in b["paragraphs"]:
                for s in para["sentences"]:
                    yield s


def fix_links(pages: dict[int, dict]) -> list[str]:
    log = []
    nums = sorted(pages)
    for n in nums:
        page = pages[n]
        ss = list(sentences(page))
        if not ss:
            continue
        last = ss[-1]
        nxt = pages.get(n + 1)
        if last.get("continuesOn"):
            if not nxt or not list(sentences(nxt)):
                log.append(f"p{n:03d}: continuesOn ohne Folgeseite -> entfernt")
                last.pop("continuesOn")
                continue
            first = list(sentences(nxt))[0]
            if last["continuesOn"] != first["id"]:
                log.append(f"p{n:03d}: continuesOn {last['continuesOn']} -> {first['id']}")
                last["continuesOn"] = first["id"]
            if first.get("continuesFrom") != last["id"]:
                log.append(f"p{n+1:03d}: continuesFrom -> {last['id']}")
                first["continuesFrom"] = last["id"]
        # Folgeseite behauptet Fortsetzung, aber hier fehlt continuesOn
        if nxt:
            nss = list(sentences(nxt))
            if nss and nss[0].get("continuesFrom") and not last.get("continuesOn"):
                log.append(f"p{n:03d}: continuesOn ergänzt -> {nss[0]['id']}")
                last["continuesOn"] = nss[0]["id"]
                nss[0]["continuesFrom"] = last["id"]
    # verwaiste continuesFrom (vorige Seite fehlt)
    for n in nums:
        ss = list(sentences(pages[n]))
        if ss and ss[0].get("continuesFrom") and (n - 1) not in pages:
            log.append(f"p{n:03d}: continuesFrom ohne Vorseite -> entfernt")
            ss[0].pop("continuesFrom")
    return log


def merge_glossary() -> tuple[dict, dict]:
    gloss = load(GLOSS)
    conflicts: dict[str, list] = {}
    for f in sorted(GNEW.glob("p*.json")):
        try:
            new = load(f)
        except Exception as e:  # noqa: BLE001
            conflicts.setdefault("_defekt", []).append(f"{f.name}: {e}")
            continue
        for gid, e in new.items():
            if not isinstance(e, dict) or "lt" not in e:
                continue
            e = dict(e)
            src = f.stem
            if gid in gloss:
                if gloss[gid].get("lt") != e.get("lt"):
                    conflicts.setdefault(gid, []).append({"page": src, "de": e.get("de"), "lt": e.get("lt"),
                                                          "confidence": e.get("confidence")})
                continue
            e.setdefault("firstPage", src)
            gloss[gid] = e
    return gloss, conflicts


def main() -> None:
    dry = "--dry" in sys.argv
    pages = {int(p.stem[1:]): load(p) for p in sorted(PAGES.glob("p*.json"))}
    log = fix_links(pages)
    gloss, conflicts = merge_glossary()
    missing = []
    for n, page in pages.items():
        for b in page["blocks"]:
            for para in b.get("paragraphs", []):
                for s in para["sentences"]:
                    for t in s.get("terms", []):
                        gid = t.get("glossaryId")
                        if gid and gid not in gloss:
                            missing.append(f"p{n:03d} {s['id']}: {gid}")
    print("\n".join(log) or "Verkettung: nichts zu tun")
    print(f"Glossar: {len(gloss)} Einträge, {len(conflicts)} Konflikte, {len(missing)} fehlende glossaryIds")
    for m in missing[:20]:
        print("  fehlt:", m)
    if not dry:
        for n, page in pages.items():
            save(PAGES / f"p{n:03d}.json", page)
        save(GLOSS, gloss)
        save(ROOT / "content_plain/glossary_conflicts.json", conflicts)


if __name__ == "__main__":
    main()
