"""Shared helpers for reading and writing the animal data files.

The list lives in data/animals/: index.json names the files in a fixed order (the game
concatenates them in that order), and each file is a JSON array with one animal per line.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "animals"
MANIFEST = DATA / "index.json"

# Written by hand.
HAND_FIELDS = ["scientific", "common", "class", "order", "family", "region", "diet", "size", "facts", "wiki"]
# Filled in by tools/enrich.py.
GENERATED_FIELDS = ["photo", "url", "map", "status"]
FIELD_ORDER = HAND_FIELDS + GENERATED_FIELDS


def file_names() -> list[str]:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))["files"]


def load(name: str) -> list[dict]:
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def load_all() -> list[tuple[str, dict]]:
    """Every animal with the file it came from, in game order (missing files are skipped)."""
    return [(name, a) for name in file_names() if (DATA / name).exists() for a in load(name)]


def save(name: str, animals: list[dict]) -> None:
    """Write one animal per line with a stable key order, so diffs stay readable."""
    lines = []
    for a in animals:
        ordered = {k: a[k] for k in FIELD_ORDER if k in a}
        ordered.update({k: v for k, v in a.items() if k not in ordered})
        lines.append(json.dumps(ordered, ensure_ascii=False, separators=(",", ":")))
    text = "[\n" + ",\n".join(lines) + "\n]\n"
    (DATA / name).write_text(text, encoding="utf-8", newline="\n")
