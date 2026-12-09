"""Check the animal data files for mistakes before committing.

Usage:  python tools/validate.py
Exits with status 1 if any problem is found. Warnings don't fail the check.
"""
import re
import sys
import unicodedata
from collections import Counter

from dataio import GENERATED_FIELDS, HAND_FIELDS, file_names, load_all

REQUIRED = ["scientific", "common", "class", "order", "family", "region", "diet", "size", "facts"]
ALLOWED = set(HAND_FIELDS) | set(GENERATED_FIELDS)
STATUSES = {"LC", "NT", "VU", "EN", "CR", "EW", "EX", "DD"}
MAX_FACT = 160
MAX_SHORT = 48  # diet and size


def normalize(name: str) -> str:
    """Lowercase, no accents, letters/digits only, so near-identical names are caught."""
    text = unicodedata.normalize("NFD", name)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]", "", text.lower())


def main() -> int:
    animals = load_all()
    problems, warnings = [], []
    seen_sci, seen_common = {}, {}

    for file, a in animals:
        label = f"{file}: {a.get('scientific', '?')}"
        for key in REQUIRED:
            if key not in a:
                problems.append(f"{label}: missing '{key}'")
        for key in a:
            if key not in ALLOWED:
                problems.append(f"{label}: unknown field '{key}'")
        for key in ["scientific", "common", "class", "order", "family", "region", "diet", "size", "wiki"]:
            if key in a and (not isinstance(a[key], str) or not a[key].strip()):
                problems.append(f"{label}: '{key}' must be a non-empty string")
        for key in ["diet", "size"]:
            if len(a.get(key, "")) > MAX_SHORT:
                problems.append(f"{label}: '{key}' is longer than {MAX_SHORT} characters")

        facts = a.get("facts")
        if not isinstance(facts, list) or not 1 <= len(facts) <= 2:
            problems.append(f"{label}: 'facts' must be a list of 1 or 2 sentences")
        else:
            for f in facts:
                if not isinstance(f, str) or not f.strip():
                    problems.append(f"{label}: empty fact")
                elif len(f) > MAX_FACT:
                    problems.append(f"{label}: fact longer than {MAX_FACT} characters: {f[:40]}...")
                elif not f.rstrip().endswith((".", "!", "?")):
                    problems.append(f"{label}: fact should end with punctuation: {f[:40]}...")

        if "status" in a and a["status"] not in STATUSES:
            problems.append(f"{label}: unknown status '{a['status']}'")

        sci = a.get("scientific", "")
        if not re.fullmatch(r"[A-Z][a-z]+ [a-z]+( [a-z]+)?", sci):
            problems.append(f"{label}: scientific name should look like 'Genus species'")
        if sci in seen_sci:
            problems.append(f"{label}: duplicate scientific name (also in {seen_sci[sci]})")
        seen_sci[sci] = file

        # Common names label the photos on the second try, so they must be unique.
        key = normalize(a.get("common", ""))
        if key in seen_common:
            problems.append(f"{label}: common name '{a['common']}' is also used by {seen_common[key]}")
        seen_common[key] = sci

    # Wrong options come from the closest relatives, so lonely animals get weaker options.
    families = Counter(a["family"] for _, a in animals if "family" in a)
    orders = Counter(a["order"] for _, a in animals if "order" in a)
    lonely = [a["scientific"] for _, a in animals
              if families.get(a.get("family")) == 1 and orders.get(a.get("order")) == 1]
    if lonely:
        warnings.append(f"{len(lonely)} animal(s) with no other member of their order: {', '.join(lonely)}")

    no_photo = [a["scientific"] for _, a in animals if "photo" not in a]
    if no_photo:
        warnings.append(f"{len(no_photo)} animal(s) not enriched yet (run tools/enrich.py)")

    classes = Counter(a.get("class") for _, a in animals)
    per_file = Counter(f for f, _ in animals)
    print(f"{len(animals)} animals in {len(file_names())} files")
    for f in file_names():
        print(f"  {f:<28} {per_file[f]}")
    print("Classes: " + ", ".join(f"{c} {n}" for c, n in classes.most_common()))
    with_map = sum(1 for _, a in animals if "map" in a)
    print(f"Range maps: {with_map}/{len(animals)}")

    for w in warnings:
        print("warning: " + w)
    if problems:
        print(f"\n{len(problems)} problem(s):")
        for p in problems:
            print("  - " + p)
        return 1
    print("\nOK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
