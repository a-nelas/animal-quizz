// Binomen: one animal a day. Show its scientific name and four photos; pick the right one.

const LAUNCH = "2026-12-09";       // exhibit #1
const SEED = 0x5eed1e;             // fixed so everyone gets the same animals
const STORAGE_KEY = "binomen:v2";
const DATA_DIR = "data/animals/";
const LETTERS = ["A", "B", "C", "D"];
const MAX_TRIES = 2;                // photos only, then photos with common names

/** Classes that count as one broad group when looking for look-alike options. */
const CLASS_GROUP = {
  Actinopterygii: "fish", Chondrichthyes: "fish", Actinistia: "fish", Dipnoi: "fish",
  Myxini: "fish", Petromyzontida: "fish",
  Insecta: "arthropods", Arachnida: "arthropods", Malacostraca: "arthropods",
  Merostomata: "arthropods", Chilopoda: "arthropods", Diplopoda: "arthropods",
  Cephalopoda: "molluscs", Gastropoda: "molluscs", Bivalvia: "molluscs",
  Hydrozoa: "cnidarians", Scyphozoa: "cnidarians", Cubozoa: "cnidarians", Anthozoa: "cnidarians",
  Asteroidea: "echinoderms", Echinoidea: "echinoderms",
  Clitellata: "annelids", Polychaeta: "annelids",
};

const IUCN = {
  LC: "Least Concern", NT: "Near Threatened", VU: "Vulnerable", EN: "Endangered",
  CR: "Critically Endangered", EW: "Extinct in the Wild", EX: "Extinct", DD: "Data Deficient",
};

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- utilities

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rnd) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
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

/** The day's animal: a seeded shuffle of the list, reshuffled each time the list is used up. */
function puzzleFor(date, animals) {
  const launch = parseISODate(LAUNCH);
  const index = Math.max(0, dayNumber(date.y, date.m, date.d) - dayNumber(launch.y, launch.m, launch.d));
  const n = animals.length;
  const order = shuffle(animals, mulberry32(SEED + Math.floor(index / n)));
  return { number: index + 1, animal: order[index % n] };
}

const genus = (a) => a.scientific.split(" ")[0];
const group = (a) => CLASS_GROUP[a.class] || a.class;

/** 0 = same genus, 1 = family, 2 = order, 3 = class, 4 = broad group (fish, molluscs...), 5 = anything. */
function distance(a, b) {
  if (genus(a) === genus(b)) return 0;
  if (a.family === b.family) return 1;
  if (a.order === b.order) return 2;
  if (a.class === b.class) return 3;
  if (group(a) === group(b)) return 4;
  return 5;
}

/**
 * Three wrong options for the day, taken from the answer's closest relatives
 * (shuffled within each level of closeness), plus spares in the same order
 * to stand in for an option whose photo can't be loaded.
 */
function pickOptions(number, answer, animals) {
  const rnd = mulberry32((SEED ^ Math.imul(number, 2654435761)) >>> 0);
  const ranked = shuffle(animals.filter((a) => a !== answer), rnd)
    .map((a) => ({ a, d: distance(answer, a) }))
    .sort((x, y) => x.d - y.d)          // stable: keeps the shuffle within a level
    .map((x) => x.a);
  return { options: shuffle([answer, ...ranked.slice(0, 3)], rnd), spares: ranked.slice(3) };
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
  return { played: 0, wins: 0, streak: 0, maxStreak: 0, lastWin: 0, dist: [0, 0] };
}

// ---------------------------------------------------------------- game state

const state = {
  animals: [],
  puzzle: null,       // { number, animal }
  options: [],        // animals in display order
  selected: -1,       // index the player has tapped but not locked in
  picks: [],          // scientific names locked in, in order (at most MAX_TRIES)
  stats: emptyStats(),
  persist: true,      // false when ?date= is used for testing
};

const answer = () => state.puzzle.animal;
const won = () => state.picks.includes(answer().scientific);
const done = () => won() || state.picks.length >= MAX_TRIES;

function save() {
  if (!state.persist) return;
  const store = loadStore();
  store.game = {
    puzzle: state.puzzle.number,
    answer: answer().scientific,
    options: state.options.map((a) => a.scientific),
    picks: state.picks,
  };
  store.stats = state.stats;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function select(i) {
  if (done() || !state.options[i] || state.picks.includes(state.options[i].scientific)) return;
  state.selected = i;
  render();
}

function lockIn() {
  if (done() || state.selected < 0) return;
  state.picks.push(state.options[state.selected].scientific);
  state.selected = -1;
  if (!done()) {
    // Missed the first try: names appear under the photos for a second go.
    save();
    render();
    return;
  }
  if (state.persist) {
    const s = state.stats;
    const n = state.puzzle.number;
    s.played += 1;
    if (won()) {
      s.wins += 1;
      s.streak = s.lastWin === n - 1 ? s.streak + 1 : 1;
      s.lastWin = n;
      s.maxStreak = Math.max(s.maxStreak, s.streak);
      s.dist[state.picks.length - 1] += 1;
    } else {
      s.streak = 0;
    }
  }
  save();
  render();
  setTimeout(() => $("result").scrollIntoView({ behavior: "smooth", block: "start" }), 450);
}

/** Streak shown today: it lapses if yesterday's exhibit was not won. */
function currentStreak() {
  const s = state.stats;
  return s.lastWin >= state.puzzle.number - 1 ? s.streak : 0;
}

const wikiTitle = (a) => (a.wiki || a.scientific).replace(/ /g, "_");
const wikiUrl = (a) => a.url || `https://en.wikipedia.org/wiki/${encodeURIComponent(wikiTitle(a))}`;

/** Only used if a stored photo URL stops working: ask Wikipedia for the current page image. */
async function fetchPhoto(animal) {
  const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle(animal))}`);
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  return (await res.json()).thumbnail?.source;
}

// ---------------------------------------------------------------- rendering

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function buildOptions() {
  const box = $("options");
  box.replaceChildren();
  state.options.forEach((animal, i) => {
    const btn = el("button", "option");
    btn.type = "button";
    btn.role = "radio";
    btn.dataset.index = i;

    const frame = el("div", "frame");
    const photo = el("div", "photo");
    const img = document.createElement("img");
    img.alt = `Photo ${LETTERS[i]}`;
    img.decoding = "async";
    let retried = false;
    img.onload = () => photo.classList.add("loaded");
    img.onerror = async () => {
      if (retried) return photo.classList.add("no-photo");
      retried = true;
      const src = await fetchPhoto(animal).catch(() => null);
      if (src && src !== img.src) img.src = src;
      else photo.classList.add("no-photo");
    };
    if (animal.photo) img.src = animal.photo;
    else img.onerror();
    photo.append(img, el("span", "photo-empty", "Photo unavailable"));
    frame.append(photo, el("span", "badge", LETTERS[i]), el("span", "mark"));

    const label = el("span", "label");
    label.append(el("strong", "", animal.common), el("em", "", animal.scientific));

    btn.append(frame, label);
    btn.addEventListener("click", () => select(i));
    box.append(btn);
  });
}

function render() {
  const a = answer();
  const finished = done();
  const named = state.picks.length > 0;   // common names show from the second try on

  [...$("options").children].forEach((btn, i) => {
    const opt = state.options[i];
    const isAnswer = opt === a;
    const isPicked = state.picks.includes(opt.scientific);
    btn.classList.toggle("selected", !finished && i === state.selected);
    btn.classList.toggle("correct", finished && isAnswer);
    btn.classList.toggle("wrong", isPicked && !isAnswer);
    btn.classList.toggle("dim", finished && !isAnswer && !isPicked);
    btn.classList.toggle("named", named);
    btn.classList.toggle("revealed", finished);
    btn.setAttribute("aria-checked", String(finished ? isPicked : i === state.selected));
    btn.disabled = finished || isPicked;
    btn.querySelector(".mark").textContent = finished && isAnswer ? "✓" : isPicked && !isAnswer ? "✗" : "";
    btn.querySelector("img").alt = named ? `Photo of a ${opt.common}` : `Photo ${LETTERS[i]}`;
  });

  $("lock-row").hidden = finished;
  $("lock-note").textContent = named
    ? "Not that one. The names are now on the placards. Last try."
    : "Choose a photograph, then lock in. Names appear after a miss.";
  $("lock-note").classList.toggle("second", named);
  $("lock-btn").disabled = state.selected < 0;
  $("lock-btn").textContent = state.selected < 0 ? "Lock in" : `Lock in ${LETTERS[state.selected]}`;

  $("result").hidden = !finished;
  if (finished) renderPlacard(a);
}

function renderPlacard(a) {
  $("verdict").textContent = !won() ? "Misidentified"
    : state.picks.length === 1 ? "Correctly identified · first try" : "Correctly identified · second try";
  $("verdict").className = `verdict ${won() ? "win" : "loss"}`;
  $("answer-common").textContent = a.common;
  $("answer-sci").textContent = a.scientific;

  const tax = $("taxonomy");
  tax.replaceChildren();
  [a.class, a.order, a.family].forEach((t, i) => {
    if (i) tax.append(el("span", "sep", "›"));
    tax.append(el("span", "", t));
  });

  const status = $("status");
  status.hidden = !IUCN[a.status];
  if (IUCN[a.status]) {
    status.className = `status s-${a.status}`;
    status.replaceChildren(el("b", "", a.status), el("span", "", IUCN[a.status]));
    status.title = "IUCN Red List category";
  }

  $("diet").textContent = a.diet;
  $("size").textContent = a.size;

  const facts = $("facts");
  facts.replaceChildren(...(a.facts || []).map((f) => el("li", "", f)));
  $("facts-box").hidden = !a.facts?.length;

  const map = $("range-map");
  $("region").textContent = a.region;
  $("range").classList.toggle("has-map", Boolean(a.map));
  $("map-credit").hidden = !a.map;
  if (a.map) {
    map.alt = `Range map of the ${a.common}`;
    map.onerror = () => { $("range").classList.remove("has-map"); $("map-credit").hidden = true; };
    map.src = a.map;
  } else {
    map.removeAttribute("src");
  }

  $("answer-link").href = wikiUrl(a);
}

function renderStats() {
  const s = state.stats;
  $("st-played").textContent = s.played;
  $("st-winpct").textContent = s.played ? Math.round((100 * s.wins) / s.played) : 0;
  $("st-streak").textContent = currentStreak();
  $("st-max").textContent = s.maxStreak;
  $("st-first").textContent = s.dist[0];
  $("st-second").textContent = s.dist[1];
}

// ---------------------------------------------------------------- share, toast, countdown

function shareText() {
  const a = answer().scientific;
  const marks = state.picks.map((p) => (p === a ? "🟩" : "🟥")).join("");
  const streak = currentStreak();
  const line = !won() ? "Misidentified"
    : state.picks.length === 1 ? "Identified from photos alone" : "Identified on the second try";
  const url = location.origin + location.pathname;
  return `Binomen · Exhibit No. ${state.puzzle.number} ${marks}\n${a}\n${line}${won() && streak > 1 ? ` · 🔥 ${streak}-day streak` : ""}\n${url}`;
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
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2000);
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

async function loadAnimals() {
  // A few retries: one file failing (e.g. a brief CDN hiccup) would otherwise stop the game.
  const getJSON = async (path, tries = 3) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(DATA_DIR + path);
        if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
        return await res.json();
      } catch (err) {
        if (attempt >= tries) throw err;
        await new Promise((r) => setTimeout(r, 600 * attempt));
      }
    }
  };
  const { files } = await getJSON("index.json");
  return (await Promise.all(files.map(getJSON))).flat();   // manifest order keeps the daily order stable
}

async function main() {
  state.animals = await loadAnimals();

  const params = new URLSearchParams(location.search);
  const override = parseISODate(params.get("date"));
  const date = override || todayLocal();
  state.persist = !override;
  state.puzzle = puzzleFor(date, state.animals);

  const store = state.persist ? loadStore() : {};
  state.stats = { ...emptyStats(), ...(store.stats || {}) };
  if (!Array.isArray(state.stats.dist) || state.stats.dist.length !== MAX_TRIES) state.stats.dist = [0, 0];
  const saved = store.game;
  const resume = saved && saved.puzzle === state.puzzle.number && saved.answer === answer().scientific;

  // Options: the saved ones when resuming (so a reload shows the same four), otherwise today's pick.
  const bySci = new Map(state.animals.map((a) => [a.scientific, a]));
  const savedAnimals = resume ? (saved.options || []).map((s) => bySci.get(s)) : [];
  if (savedAnimals.length === 4 && savedAnimals.every(Boolean) && savedAnimals.includes(answer())) {
    state.options = savedAnimals;
  } else {
    const { options, spares } = pickOptions(state.puzzle.number, answer(), state.animals);
    // Every animal should have a stored photo; swap in a relative for any that doesn't.
    state.options = options.map((a) => (a.photo || a === answer() ? a : spares.find((s) => s.photo && !options.includes(s)) || a));
  }
  if (resume) state.picks = Array.isArray(saved.picks) ? saved.picks.slice(0, MAX_TRIES) : [];

  $("puzzle-no").textContent = `Exhibit No. ${String(state.puzzle.number).padStart(3, "0")}${override ? " · preview" : ""}`;
  $("puzzle-date").textContent = new Date(date.y, date.m - 1, date.d)
    .toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  $("sci-name").textContent = answer().scientific;
  save();

  // Events
  $("lock-btn").addEventListener("click", lockIn);
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || e.target.closest?.("input, textarea")) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const n = "1234".indexOf(e.key) >= 0 ? "1234".indexOf(e.key) : "abcd".indexOf(e.key.toLowerCase());
    if (e.key.length === 1 && n >= 0) select(n);
    else if (e.key === "Enter" && state.selected >= 0 && !done()) { e.preventDefault(); lockIn(); }
  });
  $("share-btn").addEventListener("click", share);
  const openStats = () => { renderStats(); $("stats-dialog").showModal(); };
  $("stats-btn").addEventListener("click", openStats);
  $("result-stats-btn").addEventListener("click", openStats);
  $("help-btn").addEventListener("click", () => $("help-dialog").showModal());
  for (const d of document.querySelectorAll("dialog")) {
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  }

  buildOptions();
  $("loading").hidden = true;
  $("game").hidden = false;
  render();
  startCountdown();

  if (state.persist && !store.seenHelp) {
    $("help-dialog").showModal();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...loadStore(), seenHelp: true }));
  }
}

main().catch((err) => {
  console.error(err);
  $("loading").textContent = "The gallery couldn't be opened. Please refresh the page.";
});
