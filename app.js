// Binomen: one animal a day. Show its scientific name, guess the common name.

const LAUNCH = "2026-12-09";       // puzzle #1
const SEED = 0x5eed1e;             // fixed so everyone gets the same order
const MAX_GUESSES = 6;
const STORAGE_KEY = "binomen:v1";
const BLUR_PX = [26, 18, 12, 8, 4, 2]; // by number of wrong guesses so far
const HINTS = [
  { key: "class", label: "Class", taxon: true },
  { key: "order", label: "Order", taxon: true },
  { key: "family", label: "Family", taxon: true },
  { key: "region", label: "Region" },
  { key: "first", label: "Starts with" },
];
const RANKS = ["class", "order", "family"];

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- utilities

/** Lowercase, strip accents and everything but letters/digits (same rule as tools/validate.py). */
export function normalize(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledIndices(n, seed) {
  const idx = Array.from({ length: n }, (_, i) => i);
  const rnd = mulberry32(seed);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

/** Days since 1970-01-01 for a calendar date, ignoring time zones. */
function dayNumber(y, m, d) {
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

function parseISODate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
}

function todayLocal() {
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}

function puzzleFor(date, animals) {
  const launch = parseISODate(LAUNCH);
  const index = Math.max(0, dayNumber(date.y, date.m, date.d) - dayNumber(launch.y, launch.m, launch.d));
  const n = animals.length;
  const cycle = Math.floor(index / n);
  const order = shuffledIndices(n, SEED + cycle);
  return { number: index + 1, animal: animals[order[index % n]] };
}

// ---------------------------------------------------------------- storage

function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function emptyStats() {
  return { played: 0, wins: 0, streak: 0, maxStreak: 0, lastWin: 0, dist: [0, 0, 0, 0, 0, 0] };
}

// ---------------------------------------------------------------- game

const state = {
  animals: [],
  byName: new Map(),     // normalized name -> animal
  names: [],             // [{ label, key, animal }] for suggestions
  puzzle: null,          // { number, animal }
  guesses: [],           // scientific names, or null for a skip
  status: "playing",     // playing | won | lost
  stats: emptyStats(),
  persist: true,         // false when ?date= is used for testing
  wiki: null,
};

function save() {
  if (!state.persist) return;
  const store = loadStore();
  store.game = {
    puzzle: state.puzzle.number,
    answer: state.puzzle.animal.scientific,
    guesses: state.guesses,
    status: state.status,
  };
  store.stats = state.stats;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

const answer = () => state.puzzle.animal;
const wrongCount = () => state.guesses.filter((g) => g !== answer().scientific).length;
const finished = () => state.status !== "playing";
const animalBySci = (sci) => state.animals.find((a) => a.scientific === sci);

function submitGuess(animal) {
  if (finished()) return;
  if (animal && state.guesses.includes(animal.scientific)) {
    toast("You already guessed that one");
    return;
  }
  state.guesses.push(animal ? animal.scientific : null);
  const won = animal && animal.scientific === answer().scientific;
  if (won) finish("won");
  else if (state.guesses.length >= MAX_GUESSES) finish("lost");
  save();
  render({ fresh: true });
  if (finished()) setTimeout(() => $("result").scrollIntoView({ behavior: "smooth", block: "nearest" }), 350);
}

function finish(status) {
  state.status = status;
  if (!state.persist) return;
  const s = state.stats;
  const n = state.puzzle.number;
  s.played += 1;
  if (status === "won") {
    s.wins += 1;
    s.streak = s.lastWin === n - 1 ? s.streak + 1 : 1;
    s.lastWin = n;
    s.maxStreak = Math.max(s.maxStreak, s.streak);
    s.dist[state.guesses.length - 1] += 1;
  } else {
    s.streak = 0;
  }
}

/** Streak shown today: it lapses if yesterday's puzzle was not won. */
function currentStreak() {
  const s = state.stats;
  return s.lastWin >= state.puzzle.number - 1 ? s.streak : 0;
}

// ---------------------------------------------------------------- rendering

function render({ fresh = false } = {}) {
  const a = answer();
  const wrong = wrongCount();
  const done = finished();

  // Hints
  const shown = done ? HINTS.length : Math.min(wrong, HINTS.length);
  const dl = $("hint-list");
  dl.replaceChildren();
  HINTS.forEach((h, i) => {
    const dt = document.createElement("dt");
    dt.textContent = h.label;
    const dd = document.createElement("dd");
    if (i < shown) {
      dd.textContent = h.key === "first" ? `“${a.common[0].toUpperCase()}…”` : a[h.key];
      if (h.taxon) dd.classList.add("taxon");
      if (fresh && i === shown - 1 && !done) dd.classList.add("fresh");
    } else {
      dd.textContent = "· · ·";
      dd.classList.add("locked");
    }
    dl.append(dt, dd);
  });

  // Guesses
  const list = $("guess-list");
  list.replaceChildren();
  state.guesses.forEach((sci) => list.append(guessRow(sci)));

  // Form
  const left = MAX_GUESSES - state.guesses.length;
  $("guess-form").hidden = done;
  $("skip-btn").hidden = done || left <= 1;
  $("tries-left").textContent = done ? "" : `${left} ${left === 1 ? "guess" : "guesses"} left`;
  $("tries-left").parentElement.hidden = done;

  // Photo
  const photo = $("photo");
  const img = $("photo-img");
  img.style.filter = done ? "none" : `blur(${BLUR_PX[Math.min(wrong, BLUR_PX.length - 1)]}px)`;
  photo.classList.toggle("revealed", done);
  $("photo-caption").textContent = done
    ? (state.wiki?.title ? `${a.common} · photo from Wikipedia` : "")
    : "The photo sharpens with every wrong guess.";
  img.alt = done ? `Photo of a ${a.common}` : "Blurred photo of today's animal";

  // Result
  $("result").hidden = !done;
  if (done) {
    const n = state.guesses.length;
    $("result-head").textContent = state.status === "won"
      ? ["Incredible, first try!", "Brilliant!", "Great job!", "Nicely done!", "Got it!", "Phew, just in time!"][n - 1]
      : "Not this time. The answer was:";
    $("answer-common").textContent = a.common;
    $("answer-sci").textContent = a.scientific;
    $("answer-extract").textContent = state.wiki?.extract || "";
    $("answer-link").href = state.wiki?.url ||
      `https://en.wikipedia.org/wiki/${encodeURIComponent((a.wiki || a.scientific).replace(/ /g, "_"))}`;
  }
}

function guessRow(sci) {
  const li = document.createElement("li");
  li.className = "guess";
  if (sci === null) {
    li.classList.add("skip");
    li.textContent = "Skipped";
    return li;
  }
  const g = animalBySci(sci);
  const a = answer();
  if (sci === a.scientific) li.classList.add("correct");

  const top = document.createElement("div");
  top.className = "guess-top";
  const name = document.createElement("span");
  name.className = "guess-name";
  name.textContent = g.common;
  const s = document.createElement("span");
  s.className = "guess-sci";
  s.textContent = g.scientific;
  top.append(name, s);

  const chips = document.createElement("div");
  chips.className = "chips";
  for (const rank of RANKS) {
    const hit = g[rank] === a[rank];
    const chip = document.createElement("span");
    chip.className = `chip ${hit ? "hit" : "miss"}`;
    chip.title = `${rank[0].toUpperCase() + rank.slice(1)}: ${g[rank]} ${hit ? "(same as the answer)" : "(different)"}`;
    const em = document.createElement("em");
    em.textContent = g[rank];
    chip.append(hit ? "✓ " : "✗ ", em);
    chips.append(chip);
  }
  li.append(top, chips);
  return li;
}

function renderStats() {
  const s = state.stats;
  $("st-played").textContent = s.played;
  $("st-winpct").textContent = s.played ? Math.round((100 * s.wins) / s.played) : 0;
  $("st-streak").textContent = currentStreak();
  $("st-max").textContent = s.maxStreak;
  const max = Math.max(1, ...s.dist);
  const dist = $("dist");
  dist.replaceChildren();
  s.dist.forEach((count, i) => {
    const row = document.createElement("div");
    row.className = "dist-row";
    const label = document.createElement("span");
    label.textContent = i + 1;
    const bar = document.createElement("div");
    bar.className = "dist-bar";
    if (state.status === "won" && state.guesses.length === i + 1) bar.classList.add("today");
    bar.style.width = `${Math.max(8, (100 * count) / max)}%`;
    bar.textContent = count;
    row.append(label, bar);
    dist.append(row);
  });
}

// ---------------------------------------------------------------- photo

async function loadWiki(animal) {
  const title = (animal.wiki || animal.scientific).replace(/ /g, "_");
  const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  const s = await res.json();
  return {
    title: s.title,
    extract: s.extract,
    url: s.content_urls?.desktop?.page,
    thumb: s.thumbnail?.source,
    original: s.originalimage?.source,
    originalWidth: s.originalimage?.width || 0,
  };
}

async function showPhoto() {
  const photo = $("photo");
  const img = $("photo-img");
  try {
    state.wiki = await loadWiki(answer());
  } catch {
    state.wiki = null;
  }
  const w = state.wiki;
  if (!w || !w.thumb) {
    photo.classList.add("no-photo");
    img.hidden = true;
    render();
    return;
  }
  // Prefer a larger standard thumbnail; fall back to the default one if that size is refused.
  const big = w.originalWidth > 960 ? w.thumb.replace(/\/\d+px-/, "/960px-") : w.original || w.thumb;
  img.onerror = () => {
    if (img.src !== w.thumb) img.src = w.thumb;
    else { photo.classList.add("no-photo"); img.hidden = true; }
  };
  img.src = big;
  render();
}

// ---------------------------------------------------------------- suggestions

let active = -1;
let current = [];

function updateSuggestions() {
  const input = $("guess-input");
  const box = $("suggestions");
  const q = normalize(input.value);
  current = [];
  if (q) {
    // Best match per animal: the name starting with the query beats a later word starting
    // with it, which beats a match mid-word; then the common name beats an alias.
    const taken = new Set(state.guesses);
    const best = new Map();
    for (const n of state.names) {
      if (taken.has(n.animal.scientific) || !n.key.includes(q)) continue;
      const tier = n.key.startsWith(q) ? 0 : n.words.some((w) => w.startsWith(q)) ? 1 : 2;
      const rank = tier * 2 + (n.isCommon ? 0 : 1);
      const prev = best.get(n.animal.scientific);
      if (!prev || rank < prev.rank) best.set(n.animal.scientific, { ...n, tier, rank });
    }
    // Within a tier, shorter names first so "Peacock" shows above "Peacock spider".
    current = [...best.values()]
      .sort((x, y) => x.tier - y.tier || x.key.length - y.key.length || x.label.localeCompare(y.label))
      .slice(0, 8);
  }
  active = current.length ? 0 : -1;
  box.replaceChildren();
  current.forEach((n, i) => {
    const li = document.createElement("li");
    li.role = "option";
    li.id = `sugg-${i}`;
    li.setAttribute("aria-selected", i === active ? "true" : "false");
    const label = document.createElement("span");
    label.textContent = n.label;
    li.append(label);
    if (!n.isCommon) {
      const small = document.createElement("small");
      small.textContent = n.animal.common;
      li.append(small);
    }
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      choose(n);
    });
    box.append(li);
  });
  box.hidden = !current.length;
  input.setAttribute("aria-expanded", String(!!current.length));
  input.setAttribute("aria-activedescendant", active >= 0 ? `sugg-${active}` : "");
}

function moveActive(delta) {
  if (!current.length) return;
  active = (active + delta + current.length) % current.length;
  [...$("suggestions").children].forEach((li, i) => {
    li.setAttribute("aria-selected", i === active ? "true" : "false");
    if (i === active) li.scrollIntoView({ block: "nearest" });
  });
  $("guess-input").setAttribute("aria-activedescendant", `sugg-${active}`);
}

function closeSuggestions() {
  current = [];
  active = -1;
  $("suggestions").hidden = true;
  $("guess-input").setAttribute("aria-expanded", "false");
}

function choose(n) {
  $("guess-input").value = "";
  closeSuggestions();
  submitGuess(n.animal);
  $("guess-input").focus();
}

function submitTyped() {
  const input = $("guess-input");
  const typed = normalize(input.value);
  if (!typed) return;
  const exact = state.byName.get(typed);
  if (exact) {
    input.value = "";
    closeSuggestions();
    submitGuess(exact);
    return;
  }
  if (active >= 0 && current[active]) {
    choose(current[active]);
    return;
  }
  input.classList.remove("shake");
  void input.offsetWidth;
  input.classList.add("shake");
  toast("Not in the animal list, pick a suggestion");
}

// ---------------------------------------------------------------- share, toast, countdown

function shareText() {
  const a = answer();
  const score = state.status === "won" ? `${state.guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
  const rows = state.guesses.map((sci) => {
    if (sci === null) return "⏭️";
    if (sci === a.scientific) return "🎯";
    const g = animalBySci(sci);
    return RANKS.map((r) => (g[r] === a[r] ? "🟩" : "⬜")).join("");
  });
  const url = location.origin + location.pathname;
  return `Binomen #${state.puzzle.number} ${score}\n${a.scientific}\n${rows.join("\n")}\n${url}`;
}

async function share() {
  const text = shareText();
  try {
    await navigator.clipboard.writeText(text);
    toast("Result copied to clipboard");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    toast(ok ? "Result copied to clipboard" : "Couldn't copy, sorry");
  }
}

let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
}

function startCountdown() {
  const tick = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const secs = Math.max(0, Math.floor((next - now) / 1000));
    if (secs === 0 && state.persist) location.reload();
    const pad = (x) => String(x).padStart(2, "0");
    $("countdown").textContent = `${pad(Math.floor(secs / 3600))}:${pad(Math.floor(secs / 60) % 60)}:${pad(secs % 60)}`;
  };
  tick();
  setInterval(tick, 1000);
}

// ---------------------------------------------------------------- start

async function main() {
  const res = await fetch("data/animals.json");
  state.animals = await res.json();
  for (const a of state.animals) {
    for (const [i, label] of [a.common, ...(a.aliases || [])].entries()) {
      const key = normalize(label);
      if (!state.byName.has(key)) state.byName.set(key, a);
      const words = label.toLowerCase().split(/[\s-]+/).map(normalize);
      state.names.push({ label, key, words, animal: a, isCommon: i === 0 });
    }
  }
  state.names.sort((x, y) => x.label.localeCompare(y.label));

  const params = new URLSearchParams(location.search);
  const override = parseISODate(params.get("date"));
  const date = override || todayLocal();
  state.persist = !override;
  state.puzzle = puzzleFor(date, state.animals);

  const store = state.persist ? loadStore() : {};
  state.stats = { ...emptyStats(), ...(store.stats || {}) };
  const g = store.game;
  if (g && g.puzzle === state.puzzle.number && g.answer === state.puzzle.animal.scientific) {
    state.guesses = g.guesses || [];
    state.status = g.status || "playing";
  }

  $("puzzle-no").textContent = `No. ${state.puzzle.number}${override ? " (preview)" : ""}`;
  $("puzzle-date").textContent = new Date(date.y, date.m - 1, date.d)
    .toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  $("sci-name").textContent = state.puzzle.animal.scientific;

  // Events
  const input = $("guess-input");
  input.addEventListener("input", updateSuggestions);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); moveActive(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveActive(-1); }
    else if (e.key === "Escape") closeSuggestions();
  });
  input.addEventListener("blur", () => setTimeout(closeSuggestions, 100));
  $("guess-form").addEventListener("submit", (e) => { e.preventDefault(); submitTyped(); });
  $("skip-btn").addEventListener("click", () => submitGuess(null));
  $("share-btn").addEventListener("click", share);
  const openStats = () => { renderStats(); $("stats-dialog").showModal(); };
  $("stats-btn").addEventListener("click", openStats);
  $("result-stats-btn").addEventListener("click", openStats);
  $("help-btn").addEventListener("click", () => $("help-dialog").showModal());
  for (const d of document.querySelectorAll("dialog")) {
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  }

  $("loading").hidden = true;
  $("game").hidden = false;
  render();
  startCountdown();
  showPhoto();

  if (state.persist && !store.seenHelp) {
    $("help-dialog").showModal();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadStore(), seenHelp: true }));
  }
}

main().catch((err) => {
  console.error(err);
  $("loading").textContent = "Couldn't load today's animal. Please refresh the page.";
});
