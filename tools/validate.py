"""Check data/animals.json for mistakes before committing.

Usage:  python tools/validate.py
Exits with status 1 if any problem is found.
"""
import json
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data" / "animals.json"
REQUIRED = ["scientific", "common", "class", "order", "family", "region"]
ALLOWED = set(REQUIRED) | {"wiki"}


def normalize(name: str) -> str:
    """Lowercase, no accents, letters/digits only, so near-identical names are caught."""
    text = unicodedata.normalize("NFD", name)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", text.lower())


def main() -> int:
    animals = json.loads(DATA.read_text(encoding="utf-8"))
    problems = []
    seen_sci = {}
    seen_names = {}

    for i, a in enumerate(animals):
        label = f"#{i} {a.get('scientific', '?')}"
        for key in REQUIRED:
            if not isinstance(a.get(key), str) or not a[key].strip():
                problems.append(f"{label}: missing or empty '{key}'")
        for key in a:
            if key not in ALLOWED:
                problems.append(f"{label}: unknown field '{key}'")
        sci = a.get("scientific", "")
        if not re.fullmatch(r"[A-Z][a-z]+ [a-z]+( [a-z]+)?", sci):
            problems.append(f"{label}: scientific name should look like 'Genus species'")
        if sci in seen_sci:
            problems.append(f"{label}: duplicate scientific name (also #{seen_sci[sci]})")
        seen_sci[sci] = i

        # Common names label the photos after the game, so they must be unique.
        key = normalize(a.get("common", ""))
        if key in seen_names:
            other = animals[seen_names[key]]["scientific"]
            problems.append(f"{label}: common name is also used by {other}")
        seen_names.setdefault(key, i)

        # The puzzle shows the scientific name, so the answer must not be written in it.
        if normalize(a.get("common", "")) == normalize(sci):
            problems.append(f"{label}: common name equals the scientific name")

    classes = Counter(a.get("class") for a in animals)
    print(f"{len(animals)} animals")
    for cls, n in classes.most_common():
        print(f"  {cls:<16} {n}")

    if problems:
        print(f"\n{len(problems)} problem(s):")
        for p in problems:
            print("  - " + p)
        return 1
    print("\nOK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
