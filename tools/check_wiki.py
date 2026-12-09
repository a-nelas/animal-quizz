"""Check that every animal's Wikipedia page resolves and has a picture.

Usage:  python tools/check_wiki.py [--only "Vulpes vulpes" ...]
Calls the same page-summary endpoint the site uses, one request at a time.
"""
import argparse
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data" / "animals.json"
API = "https://en.wikipedia.org/api/rest_v1/page/summary/"
HEADERS = {"User-Agent": "animal-quiz-dataset-check/1.0 (static site maintenance script)"}


def summary(title: str, retries: int = 4):
    url = API + urllib.parse.quote(title.replace(" ", "_"), safe="")
    req = urllib.request.Request(url, headers=HEADERS)
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.load(resp)
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == retries:
                raise
            # Rate limited: wait as asked (or back off) and try again.
            wait = int(e.headers.get("Retry-After") or 0) or 5 * (attempt + 1)
            time.sleep(min(wait, 60))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", nargs="*", help="scientific names to check")
    args = parser.parse_args()

    animals = json.loads(DATA.read_text(encoding="utf-8"))
    if args.only:
        animals = [a for a in animals if a["scientific"] in args.only]

    bad = 0
    for a in animals:
        title = a.get("wiki") or a["scientific"]
        try:
            s = summary(title)
        except urllib.error.HTTPError as e:
            print(f"FAIL  {a['scientific']:<32} HTTP {e.code} for '{title}'")
            bad += 1
            continue
        issues = []
        if s.get("type") == "disambiguation":
            issues.append("disambiguation page")
        if not s.get("thumbnail"):
            issues.append("no image")
        if issues:
            bad += 1
            print(f"WARN  {a['scientific']:<32} -> '{s.get('title')}': {', '.join(issues)}")
        else:
            print(f"ok    {a['scientific']:<32} -> '{s.get('title')}'")
        time.sleep(0.6)  # stay well under Wikipedia's rate limit

    print(f"\n{len(animals) - bad}/{len(animals)} fine")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
