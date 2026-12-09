"""Look up each animal's photo, article link, range map and conservation status.

Usage (from the tools/ folder):
  python -u enrich.py                     # every file, only animals not enriched yet
  python -u enrich.py --files fish.json --refresh

Fills in the generated fields (see dataio.py):
  photo   500px photo from the Wikipedia article (its page image)
  url     the Wikipedia article
  map     500px range map: Wikidata property P181, resized by Wikimedia Commons
  status  IUCN Red List category: Wikidata property P141

The site stores these so it never has to call an API while people play.
Lookups are batched (50 titles per request) to stay well inside Wikimedia's rate limits.
"""
import argparse
import json
import time
import urllib.error
import urllib.parse
import urllib.request

from dataio import file_names, load, save

HEADERS = {"User-Agent": "animal-quiz-dataset-enrich/2.0 (static site maintenance script)"}
WIDTH = 500
BATCH = 50
PAUSE = 1.0
IUCN = {
    "Q211005": "LC", "Q719675": "NT", "Q278113": "VU", "Q11394": "EN",
    "Q219127": "CR", "Q239509": "EW", "Q237350": "EX", "Q3245245": "DD",
}


def get_json(base: str, params: dict, retries: int = 6):
    url = base + "?" + urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    req = urllib.request.Request(url, headers=HEADERS)
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.load(resp)
            time.sleep(PAUSE)
            return data
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == retries:
                raise
            wait = min(int(e.headers.get("Retry-After") or 0) or 10 * (attempt + 1), 90)
            print(f"    (HTTP {e.code}, waiting {wait} s)", flush=True)
            time.sleep(wait)
        except urllib.error.URLError:
            if attempt == retries:
                raise
            time.sleep(10)


def chunks(items, n=BATCH):
    for i in range(0, len(items), n):
        yield items[i:i + n]


def resolve(query: dict, titles: list[str]) -> dict:
    """Map each requested title to the final page title after normalising and redirects."""
    step = {}
    for key in ("normalized", "redirects"):
        for r in query.get(key, []):
            step[r["from"]] = r["to"]
    out = {}
    for t in titles:
        seen = t
        for _ in range(5):
            if seen not in step:
                break
            seen = step[seen]
        out[t] = seen
    return out


def best_claim(claims: dict, prop: str):
    """The preferred (else first normal-rank) value of a Wikidata property."""
    values = [c for c in claims.get(prop, []) if c.get("rank") != "deprecated"
              and c.get("mainsnak", {}).get("snaktype") == "value"]
    values.sort(key=lambda c: c.get("rank") != "preferred")
    return values[0]["mainsnak"]["datavalue"]["value"] if values else None


def enrich_all(animals: list[dict]) -> dict:
    """Fill in the generated fields for these animals; return {scientific: [problems]}."""
    issues = {a["scientific"]: [] for a in animals}
    title_of = {a["scientific"]: a.get("wiki") or a["scientific"] for a in animals}
    qid_of = {}

    # 1. Wikipedia: page image, article URL and Wikidata item, 50 pages at a time.
    for group in chunks(animals):
        titles = [title_of[a["scientific"]] for a in group]
        q = get_json("https://en.wikipedia.org/w/api.php", {
            "action": "query", "redirects": 1, "titles": "|".join(titles),
            "prop": "pageimages|pageprops|info", "inprop": "url",
            "piprop": "thumbnail", "pithumbsize": WIDTH, "pilimit": BATCH,
            "ppprop": "wikibase_item|disambiguation",
        })["query"]
        pages = {p["title"]: p for p in q.get("pages", [])}
        final = resolve(q, titles)
        for a in group:
            sci = a["scientific"]
            page = pages.get(final[title_of[sci]])
            if not page or page.get("missing"):
                issues[sci].append(f"no Wikipedia page ('{title_of[sci]}')")
                a.pop("photo", None)
                continue
            props = page.get("pageprops", {})
            if "disambiguation" in props:
                issues[sci].append(f"'{page['title']}' is a disambiguation page")
            thumb = (page.get("thumbnail") or {}).get("source")
            if thumb:
                a["photo"] = thumb
            else:
                a.pop("photo", None)
                issues[sci].append("no photo")
            a["url"] = page.get("fullurl") or "https://en.wikipedia.org/wiki/" + urllib.parse.quote(page["title"].replace(" ", "_"))
            if props.get("wikibase_item"):
                qid_of[sci] = props["wikibase_item"]

    # 2. Wikidata: IUCN status and range-map file name.
    map_file_of = {}
    qids = sorted(set(qid_of.values()))
    entities = {}
    for group in chunks(qids):
        data = get_json("https://www.wikidata.org/w/api.php", {
            "action": "wbgetentities", "props": "claims", "ids": "|".join(group),
        })
        entities.update(data.get("entities", {}))
    for a in animals:
        sci = a["scientific"]
        claims = entities.get(qid_of.get(sci, ""), {}).get("claims", {})
        status = best_claim(claims, "P141")
        if status and IUCN.get(status.get("id")):
            a["status"] = IUCN[status["id"]]
        else:
            a.pop("status", None)
        map_file = best_claim(claims, "P181")
        if map_file:
            map_file_of[sci] = "File:" + map_file

    # 3. Commons: a 500px thumbnail of each range map.
    files = sorted(set(map_file_of.values()))
    thumb_of = {}
    for group in chunks(files):
        q = get_json("https://commons.wikimedia.org/w/api.php", {
            "action": "query", "titles": "|".join(group),
            "prop": "imageinfo", "iiprop": "url", "iiurlwidth": WIDTH,
        })["query"]
        final = resolve(q, group)
        pages = {p["title"]: p for p in q.get("pages", [])}
        for f in group:
            ii = (pages.get(final[f], {}).get("imageinfo") or [{}])[0]
            if ii.get("thumburl") or ii.get("url"):
                thumb_of[f] = ii.get("thumburl") or ii["url"]
    for a in animals:
        f = map_file_of.get(a["scientific"])
        if f and f in thumb_of:
            a["map"] = thumb_of[f]
        else:
            a.pop("map", None)
    return issues


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--files", nargs="*", help="data files to process (default: all)")
    parser.add_argument("--refresh", action="store_true", help="look up animals that already have data")
    args = parser.parse_args()

    no_photo, no_map, done = [], [], 0
    for name in args.files or file_names():
        animals = load(name)
        todo = [a for a in animals if args.refresh or "photo" not in a]
        print(f"{name}: {len(todo)} to look up", flush=True)
        if not todo:
            continue
        issues = enrich_all(todo)
        save(name, animals)
        done += len(todo)
        for a in todo:
            problems = issues[a["scientific"]]
            if problems or "map" not in a:
                extra = "" if "map" in a else "  (no map)"
                print(f"  {'WARN' if problems else 'ok  '} {a['scientific']:<32} {'; '.join(problems)}{extra}", flush=True)
            if "photo" not in a:
                no_photo.append(a["scientific"])
            if "map" not in a:
                no_map.append(a["scientific"])

    print(f"\nLooked up {done}. Without photo: {len(no_photo)}. Without range map: {len(no_map)}.")
    for sci in no_photo:
        print("  no photo: " + sci)
    return 1 if no_photo else 0


if __name__ == "__main__":
    raise SystemExit(main())
