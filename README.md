# Binomen 🦎

A daily quiz about animal scientific names. Every day there is one animal: you see its
scientific name (e.g. *Vulpes vulpes*) and four photos, and pick the one that shows it.
The first try is photos only; after a miss, the common names appear under the photos and you
get one more try.

- The three wrong photos are chosen to be tricky: usually one from the same order,
  one from the same class and one from anywhere.
- When the game ends, every photo shows its common and scientific name, and you get today's
  animal's class, order, family, region and a short Wikipedia description.
- Photos and descriptions are loaded from Wikipedia's page-summary API.
- Everyone gets the same animal and photos on the same day; the puzzle changes at local midnight.
- Stats, streaks and today's answer are kept in the browser (`localStorage`).
- Keyboard: `1`–`4` or `A`–`D` to choose, `Enter` to lock in.

It is a plain static site (HTML, CSS, JavaScript, one JSON file): no build step, no dependencies.

## Run locally

The page loads `data/animals.json` with `fetch`, so it needs a web server rather than opening the file directly:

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

`data/animals.json` holds one entry per animal:

```json
{"scientific":"Vulpes vulpes","common":"Red fox",
 "class":"Mammalia","order":"Carnivora","family":"Canidae",
 "region":"Across the Northern Hemisphere"}
```

- `wiki` (optional): Wikipedia article title, when the scientific name doesn't lead to the right page.

After editing, check it:

```sh
python tools/validate.py     # fields and duplicates
python tools/check_wiki.py   # every Wikipedia page resolves and has a photo
```

The daily order is a seeded shuffle of the whole list, so **adding or removing animals changes
which animal falls on which future day** (past days don't matter). Each pass through the list uses
a new shuffle. Every animal also serves as a wrong option, so each one needs a working photo.
