"""Hilfsfunktionen zur Zuordnung von Buchseiten zu Scan-Dateien via _drive_index.json."""

from __future__ import annotations

import json
from pathlib import Path

DriveEntry = tuple[str, str, int]


def load_drive_index(index_path: Path) -> list[DriveEntry]:
    """Laedt _drive_index.json als Liste von (drive_id, filename, size_bytes)."""
    if not index_path.exists():
        raise FileNotFoundError(f"Drive-Index nicht gefunden: {index_path}")
    raw = json.loads(index_path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise ValueError(f"Ungueltiges Format in {index_path}: JSON-Liste erwartet.")
    entries: list[DriveEntry] = []
    for pos, item in enumerate(raw):
        if not isinstance(item, list) or len(item) != 3:
            raise ValueError(f"Ungueltiger Eintrag an Position {pos} in {index_path}.")
        drive_id, filename, size_raw = item
        entries.append((str(drive_id), str(filename), int(size_raw)))
    return entries


def page_to_index(page: int) -> int:
    """Rechnet 1-basierte Buchseite in 0-basierten Listenindex um."""
    if isinstance(page, bool) or not isinstance(page, int) or page < 1:
        raise ValueError(f"Buchseite muss eine ganze Zahl >= 1 sein (erhalten: {page!r}).")
    return page - 1


def index_to_page(index: int) -> int:
    """Rechnet 0-basierten Listenindex in 1-basierte Buchseite um."""
    if isinstance(index, bool) or not isinstance(index, int) or index < 0:
        raise ValueError(f"Listenindex muss eine ganze Zahl >= 0 sein (erhalten: {index!r}).")
    return index + 1


def page_side(page: int) -> str:
    """Gibt die Lage der Buchseite im aufgeschlagenen Buch zurueck ('left' oder 'right')."""
    page_to_index(page)
    return "left" if page % 2 == 0 else "right"


def resolve_page_photo(
    page: int,
    raw_scans_dir: Path,
    index_path: Path | None = None,
    must_exist: bool = True,
) -> Path:
    """Loest Buchseite ueber _drive_index.json auf den Pfad des Scan-Fotos auf."""
    idx = page_to_index(page)
    resolved_index_path = index_path if index_path is not None else raw_scans_dir / "_drive_index.json"
    entries = load_drive_index(resolved_index_path)
    if idx >= len(entries):
        raise IndexError(
            f"Seite {page} (Index {idx}) liegt ausserhalb des Index ({len(entries)} Eintraege in {resolved_index_path})."
        )
    _, filename, _ = entries[idx]
    photo_path = raw_scans_dir / filename
    if must_exist and not photo_path.exists():
        raise FileNotFoundError(
            f"Foto fuer Seite {page} (Index {idx}, Datei '{filename}') nicht gefunden unter: {photo_path}"
        )
    return photo_path
