// Binomen: one animal a day. Show its scientific name and four photos; pick the right one.

const LAUNCH = "2026-12-09";       // puzzle #1
const SEED = 0x5eed1e;             // fixed so everyone gets the same animals
const STORAGE_KEY = "binomen:v2";
const LETTERS = ["A", "B", "C", "D"];
const MAX_TRIES = 2;                // photos only, then photos with common names
const PHOTO_WIDTH = 500;           // a standard Wikimedia thumbnail width
const DETAILS = [
  { key: "class", label: "Class", taxon: true },
  { key: "order", label: "Order", taxon: true },
  { key: "family", label: "Family", taxon: true },
  { key: "region", label: "Region" },
];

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

/**
 * Three wrong options for the day: a relative from the same order (when there is one),
 * one from the same class, and one from anywhere. Also returns spares, in a fixed order,
 * to stand in for an option whose photo can't be loaded.
 */
function pickOptions(number, answer, animals) {
  const rnd = mulberry32((SEED ^ Math.imul(number, 2654435761)) >>> 0);
  const others = shuffle(animals.filter((a) => a !== answer), rnd);
  const picks = [];
  const take = (list) => {
    const a = list.find((x) => !picks.includes(x));
    if (a) picks.push(a);
  };
  take(others.filter((a) => a.order === answer.order));
  take(others.filter((a) => a.class === answer.class && a.order !== answer.order));
  while (picks.length < 3) take(others);
  return {
    options: shuffle([answer, ...picks], rnd),
    spares: others.filter((a) => !picks.includes(a)),
  };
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
  options: [],        // [{ animal, wiki }] in display order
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
    options: state.options.map((o) => o.animal.scientific),
    picks: state.picks,
  };
  store.stats = state.stats;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function select(i) {
  if (done() || !state.options[i] || state.picks.includes(state.options[i].animal.scientific)) return;
  state.selected = i;
  render();
}

function lockIn() {
  if (done() || state.selected < 0) return;
  state.picks.push(state.options[state.selected].animal.scientific);
  state.selected = -1;
  if (!done()) {
    // Missed the first try: names appear under the photos for a second go.
    save();
    render();
    toast("Not that one! Here are the names, one more try.");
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
  setTimeout(() => $("result").scrollIntoView({ behavior: "smooth", block: "start" }), 400);
}

/** Streak shown today: it lapses if yesterday's puzzle was not won. */
function currentStreak() {
  const s = state.stats;
  return s.lastWin >= state.puzzle.number - 1 ? s.streak : 0;
}

// ---------------------------------------------------------------- Wikipedia

async function loadWiki(animal) {
  const title = (animal.wiki || animal.scientific).replace(/ /g, "_");
  const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  const s = await res.json();
  const thumb = s.thumbnail?.source;
  const width = s.originalimage?.width || 0;
  return {
    extract: s.extract,
    url: s.content_urls?.desktop?.page,
    thumb,
    // A larger standard size when the original is big enough; the default thumbnail otherwise.
    photo: thumb && width > PHOTO_WIDTH ? thumb.replace(/\/\d+px-/, `/${PHOTO_WIDTH}px-`) : thumb,
  };
}

/** Fetch each option's page; swap in a spare for any wrong option that has no photo. */
async function resolveOptions(animals, spares) {
  return Promise.all(animals.map(async (animal) => {
    let current = animal;
    for (;;) {
      const wiki = await loadWiki(current).catch(() => null);
      if (wiki?.photo || current === answer() || !spares.length) return { animal: current, wiki };
      current = spares.shift();
    }
  }));
}

// ---------------------------------------------------------------- rendering

function buildOptions() {
  const box = $("options");
  box.replaceChildren();
  state.options.forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option";
    btn.role = "radio";
    btn.dataset.index = i;

    const frame = document.createElement("div");
    frame.className = "option-photo";
    const img = document.createElement("img");
    img.alt = `Photo ${LETTERS[i]}`;
    img.decoding = "async";
    const empty = document.createElement("span");
    empty.className = "option-empty";
    empty.textContent = "Photo unavailable";
    if (opt.wiki?.photo) {
      img.onload = () => frame.classList.add("loaded");
      img.onerror = () => {
        if (img.src !== opt.wiki.thumb) img.src = opt.wiki.thumb;
        else frame.classList.add("no-photo");
      };
      img.src = opt.wiki.photo;
    } else {
      frame.classList.add("no-photo");
    }
    frame.append(img, empty);

    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = LETTERS[i];

    const caption = document.createElement("span");
    caption.className = "option-caption";
    const name = document.createElement("strong");
    name.textContent = opt.animal.common;
    const sci = document.createElement("em");
    sci.textContent = opt.animal.scientific;
    caption.append(name, sci);

    btn.append(frame, badge, caption);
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
    const isAnswer = opt.animal === a;
    const isPicked = state.picks.includes(opt.animal.scientific);
    btn.classList.toggle("selected", !finished && i === state.selected);
    btn.classList.toggle("correct", finished && isAnswer);
    btn.classList.toggle("wrong", isPicked && !isAnswer);
    btn.classList.toggle("dim", finished && !isAnswer && !isPicked);
    btn.classList.toggle("named", named);
    btn.classList.toggle("revealed", finished);
    btn.setAttribute("aria-checked", String(finished ? isPicked : i === state.selected));
    btn.disabled = finished || isPicked;
    btn.querySelector("img").alt = named ? `Photo of a ${opt.animal.common}` : `Photo ${LETTERS[i]}`;
  });

  $("lock-row").hidden = finished;
  $("lock-note").textContent = named
    ? "Not that one! Here are the common names. Last try."
    : "Tap a photo, then lock in your answer. Two tries: the names appear after a miss.";
  $("lock-note").classList.toggle("second", named);
  $("lock-btn").disabled = state.selected < 0;
  $("lock-btn").textContent = state.selected < 0 ? "Lock in answer" : `Lock in ${LETTERS[state.selected]}`;

  $("result").hidden = !finished;
  if (!finished) return;

  const wiki = state.options.find((o) => o.animal === a)?.wiki;
  $("result-head").textContent = !won() ? "Not quite. Today's animal was:"
    : state.picks.length === 1 ? "Correct, first try! 🎉" : "Got it on the second try!";
  $("result-head").className = `result-head ${won() ? "win" : "loss"}`;
  $("answer-common").textContent = a.common;
  $("answer-sci").textContent = a.scientific;

  const dl = $("details");
  dl.replaceChildren();
  for (const d of DETAILS) {
    const dt = document.createElement("dt");
    dt.textContent = d.label;
    const dd = document.createElement("dd");
    dd.textContent = a[d.key];
    if (d.taxon) dd.classList.add("taxon");
    dl.append(dt, dd);
  }

  $("answer-extract").textContent = wiki?.extract || "";
  $("answer-link").href = wiki?.url ||
    `https://en.wikipedia.org/wiki/${encodeURIComponent((a.wiki || a.scientific).replace(/ /g, "_"))}`;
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
  const line = !won() ? "Missed it"
    : state.picks.length === 1 ? "Photos only, first try" : "Second try, with names";
  const url = location.origin + location.pathname;
  return `Binomen #${state.puzzle.number} ${marks}\n${a}\n${line}${won() && streak > 1 ? ` · 🔥 ${streak}-day streak` : ""}\n${url}`;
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
  let animals, spares;
  if (savedAnimals.length === 4 && savedAnimals.every(Boolean)) {
    animals = savedAnimals;
    spares = [];
  } else {
    ({ options: animals, spares } = pickOptions(state.puzzle.number, answer(), state.animals));
  }
  if (resume) state.picks = Array.isArray(saved.picks) ? saved.picks.slice(0, MAX_TRIES) : [];

  $("puzzle-no").textContent = `No. ${state.puzzle.number}${override ? " (preview)" : ""}`;
  $("puzzle-date").textContent = new Date(date.y, date.m - 1, date.d)
    .toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  $("sci-name").textContent = answer().scientific;

  state.options = await resolveOptions(animals, spares);
  save();

  // Events
  $("lock-btn").addEventListener("click", lockIn);
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]") || e.target.closest?.("input, textarea")) return;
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
  $("loading").textContent = "Couldn't load today's animal. Please refresh the page.";
});
