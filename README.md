# Binomen 🦎

A daily quiz about animal scientific names, styled as a museum gallery. Every day one animal is
on display: you see its scientific name (e.g. *Vulpes vulpes*) and four framed photographs, and
click the one that shows it. The first try is photographs only; after a miss, the common names
appear on the placards and you get one more try.

- The three wrong photographs are the answer's closest relatives in the list: same genus first,
  then family, order, class, and a broad group (fish, arthropods, molluscs...). A jaguar comes
  with a lion, a tiger and a leopard.
- When the game ends, the exhibit placard shows the animal's taxonomy, IUCN Red List status,
  diet, size, one or two curious facts and a range map (or a short region, when there is no map).
- Everyone gets the same animal and photographs on the same day; the exhibit changes at local midnight.
- Stats, streaks and today's answer are kept in the browser (`localStorage`).
- One click (or key `1`–`4` / `A`–`D`) is one guess; there is no confirm step.

It is a plain static site (HTML, CSS, JavaScript, JSON files): no build step, no dependencies.
Photo, map and status URLs are stored in the data, so playing makes no API calls; the page only
asks Wikipedia for a photo if a stored one stops loading.

## Run locally

The page loads its data with `fetch`, so it needs a web server rather than opening the file directly:

```sh
python -m http.server 8000
```

Then open <http://localhost:8000>. To preview another day without touching your saved stats, add
`?date=YYYY-MM-DD`, e.g. <http://localhost:8000/?date=2027-01-01>.

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository: **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   branch `main`, folder `/ (root)`.
3. The site appears at `https://<user>.github.io/<repo>/` after a minute.

## The animal list

The animals live in `data/animals/`, one file per group. `index.json` lists the files; the game
joins them in that order. Each file holds one entry per line:

```json
{"scientific":"Vulpes vulpes","common":"Red fox","class":"Mammalia","order":"Carnivora","family":"Canidae",
 "region":"Across the Northern Hemisphere","diet":"Omnivore","size":"45–90 cm body, 3–14 kg",
 "facts":["It hears low-pitched rodent squeaks from about 40 m away.","..."],
 "photo":"https://upload.wikimedia.org/...","url":"https://en.wikipedia.org/wiki/Red_fox",
 "map":"https://upload.wikimedia.org/...","status":"LC"}
```

Written by hand:

| Field | Notes |
| --- | --- |
| `scientific`, `common` | Both unique across all files. |
| `class`, `order`, `family` | Used for the taxonomy line and to pick look-alike options. |
| `region` | Short text; shown under the range map, or on its own when there is none. |
| `diet`, `size` | Short labels, at most 48 characters. |
| `facts` | One or two sentences, at most 160 characters each. |
| `wiki` | Optional Wikipedia title, when the scientific name doesn't lead to the right page. |

Filled in by `tools/enrich.py`: `photo` (500px page image), `url` (the article), `map`
(500px range map, Wikidata property P181) and `status` (IUCN category, Wikidata property P141).

After adding or editing animals:

```sh
cd tools
python -u enrich.py          # looks up only animals without a photo; --refresh redoes all, --files picks files
python validate.py           # fields, lengths, duplicates; warns about animals not enriched yet
```

`enrich.py` asks Wikipedia, Wikidata and Commons for 50 animals per request. Every animal also
serves as a wrong option, so each one needs a photo; the script lists any that have none.

The daily order is a seeded shuffle of the whole list, so **adding or removing animals changes
which animal falls on which future day** (past days don't matter). Each pass through the list uses
a new shuffle.
