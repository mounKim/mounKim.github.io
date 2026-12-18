// Page rendering: config binding, hero links, media slots, mini-game tabs, small bar charts.
// Data lives in data/*.json — serve the folder over HTTP (python3 -m http.server), not file://.

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const loadJSON = (p) => fetch(p, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); });

const ICONS = {
  paper: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 1h5l4 4v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1zm4.5 1.5V5.5h3zM5 8h6v1H5zm0 2h6v1H5zm0 2h4v1H5z"/></svg>',
  arxiv: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 3h3l3 4 3-4h3l-4.5 5L14 13h-3l-3-4-3 4H2l4.5-5z"/></svg>',
  code: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>',
  leaderboard: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M1 9h4v6H1zm5-8h4v14H6zm5 5h4v9h-4z"/></svg>',
};

function renderSite(site) {
  document.querySelectorAll("[data-bind]").forEach((el) => { const v = site[el.dataset.bind]; if (v != null) el.textContent = v; });

  const logo = site.institution_logo ? `<img class="inst-logo" src="${esc(site.institution_logo)}" alt="">` : "";
  const names = site.authors.map((a) => {
    const n = a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a>` : esc(a.name);
    return `<span class="a">${n}${a.mark ? `<sup>${esc(a.mark)}</sup>` : ""}</span>`;
  }).join(" ");
  $("#authors").innerHTML = `<div class="names">${names}</div><div class="affils">${logo}${esc(site.institution)}</div><div class="author-note">${esc(site.author_note)}</div>`;

  const links = site.links;
  const defs = [["arxiv", "arXiv", "pill-accent"], ["code", "Code", "pill-ghost"], ["leaderboard", "Leaderboard", ""]];
  $("#link-buttons").innerHTML = defs.filter(([k]) => k in links).map(([k, label, cls]) => {
    const href = links[k];
    const ext = href && !href.startsWith("#") ? ' target="_blank" rel="noopener"' : "";
    return `<a class="pill ${cls}${href ? "" : " disabled"}" href="${esc(href || "#")}"${ext}>${ICONS[k] || ""}<span>${label}</span></a>`;
  }).join("");

  $("#bibtex").textContent = site.bibtex;
  $("#copy-bib").onclick = async () => {
    try { await navigator.clipboard.writeText($("#bibtex").textContent); $("#copy-bib").textContent = "Copied ✓"; }
    catch { $("#copy-bib").textContent = "Copy failed"; }
    setTimeout(() => ($("#copy-bib").textContent = "Copy BibTeX"), 1400);
  };
}

// A .media block plays the real file if it exists, else shows a labelled placeholder —
// drop a file at the printed path and it appears with no HTML change.
// ---------- video hosting ----------
// Videos are referenced as "static/videos/<file>". site.json "video_base" moves
// them to a remote host (Hugging Face dataset); "?local=1" forces the local copy.
// Remote existence is decided by data/video_manifest.json (written on upload)
// instead of HEAD requests, which redirect across origins on the remote host.
let VIDEO_BASE = "";
let VIDEO_MANIFEST = null;
const LOCAL_PREFIX = "static/videos/";
const vurl = (p) => (VIDEO_BASE && p && p.startsWith(LOCAL_PREFIX)) ? VIDEO_BASE + p.slice(LOCAL_PREFIX.length) : p;
async function configureVideos(site) {
  const q = new URLSearchParams(location.search);
  // local preview serves static/videos/ directly (remote host has multi-second cold starts);
  // ?remote=1 tests the remote host locally, ?local=1 forces local anywhere.
  const isLocalHost = ["localhost", "127.0.0.1", "[::1]", ""].includes(location.hostname);
  const forceLocal = q.get("local") === "1" || (isLocalHost && q.get("remote") !== "1");
  const base = (site && site.video_base) || "";
  if (!base || forceLocal) return;
  try {
    VIDEO_MANIFEST = new Set(await loadJSON("data/video_manifest.json"));
    VIDEO_BASE = base.endsWith("/") ? base : base + "/";
  } catch (e) { console.warn("video manifest missing; using local videos", e); }
}
async function exists(path) {
  if (VIDEO_BASE && path.startsWith(LOCAL_PREFIX)) return VIDEO_MANIFEST.has(path.slice(LOCAL_PREFIX.length));
  try { return (await fetch(path, { method: "HEAD" })).ok; } catch { return false; }
}
// Videos load and play only while on screen (and pause when scrolled away): with
// a dozen autoplaying clips the browser's 6 connections per host were all busy
// streaming, which stalled everything else (e.g. switching clips).
const videoIO = new IntersectionObserver((es) => es.forEach((e) => {
  const v = e.target;
  if (e.isIntersecting) { v.preload = "auto"; v.play().catch(() => {}); }
  else if (!v.paused) v.pause();
}), { threshold: 0.25 });
const watchVideo = (v) => v && videoIO.observe(v);

async function hydrateMedia(el) {
  const { video, image, poster, label } = el.dataset;
  const path = video || image;
  if (path && (await exists(path))) {
    el.classList.remove("ph");
    el.innerHTML = video
      ? `<video src="${esc(vurl(video))}" ${poster ? `poster="${esc(poster)}"` : ""} muted loop playsinline controls preload="none"></video>`
      : `<img src="${esc(image)}" alt="${esc(label || "")}" loading="lazy">`;
    if (video) watchVideo(el.querySelector("video"));
    return;
  }
  el.classList.add("ph");
  el.innerHTML = (poster ? `<img class="ph-poster" src="${esc(poster)}" alt="">` : "") +
    `<div class="ph-label">${esc(label || "placeholder")}<span class="ph-path">${esc(path || "")}</span></div>`;
}
const hydrateAll = (root = document) => root.querySelectorAll(".media").forEach(hydrateMedia);

// ---------- mini-game tabs ----------
const LEVEL_NAMES = { 1: "Easy", 2: "Medium", 3: "Hard" };

const resultBadge = (r) => r ? `<span class="res ${r.win ? "win" : "loss"}">${r.win ? "Victory" : "Defeat"}</span>` : "";

function renderMinigames(list, lb, results = {}) {
  const tabs = $("#mg-tabs"), panel = $("#mg-panel");
  const row = (name) => lb?.entries.find((e) => e.name === name);
  const best = row("RTSGameAgent"), human = row("Human");
  tabs.innerHTML = list.map((m, i) =>
    `<button role="tab" aria-selected="${i === 0}" data-id="${m.id}">${esc(m.abbr)}<small>${esc(m.demand)}</small></button>`).join("");
  const show = (id) => {
    const m = list.find((x) => x.id === id);
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", b.dataset.id === id));
    const wr = (e) => e?.scores.mini[id]?.map((v) => (v == null ? "–" : v.toFixed(2))).join(" / ") ?? "–";
    panel.innerHTML = `
      <div class="mg-info">
        <img src="static/img/icons/${m.id}.png" alt="">
        <h3>${esc(m.name)}</h3>
        <p class="demand">${esc(m.demand)}</p>
        <p>${esc(m.desc)}</p>
        <dl class="meta">
          <dt>Task</dt><dd>${esc(m.task)}</dd>
          <dt>Actions</dt><dd>${esc(m.actions)}</dd>
          <dt>Fog-of-war</dt><dd>${m.fow ? "On" : "Off"}</dd>
          <dt>Decision interval</dt><dd>${esc(m.interval)}</dd>
        </dl>
        <div class="mg-wr"><span>RTSGameAgent <b>${wr(best)}</b></span><span>Human <b>${wr(human)}</b></span></div>
        <p class="muted small" style="margin-top:6px">Win rate at Lv.1 / Lv.2 / Lv.3</p>
      </div>
      <div class="mg-videos">
        <figure class="mg-main"><div class="media dark" data-video="static/videos/minigames/${m.id}_lv1.mp4" data-label="${esc(m.abbr)} · Lv.1"></div><figcaption></figcaption></figure>
        <div class="mg-levels" role="tablist" aria-label="Difficulty level">
          ${[1, 2, 3].map((l) => `<button class="mg-lv" role="tab" data-lv="${l}" aria-selected="${l === 1}">
            <span class="mg-lv-img"><img src="static/img/minigames/${m.id}_lv${l}.jpg" alt="" loading="lazy"><span class="mg-lv-play" aria-hidden="true"></span></span>
            <span class="mg-lv-text"><b>Lv.${l}</b><span>${LEVEL_NAMES[l]}</span>${resultBadge(results[`${m.id}_lv${l}`])}<em>Now playing</em></span>
          </button>`).join("")}
        </div>
      </div>`;
    hydrateAll(panel);
    const media = panel.querySelector(".mg-main .media");
    const select = (l) => {
      panel.querySelectorAll(".mg-lv").forEach((b) => b.setAttribute("aria-selected", b.dataset.lv === String(l)));
      const r = results[`${m.id}_lv${l}`];
      panel.querySelector(".mg-main figcaption").innerHTML = `<b>Lv.${l}</b> · ${esc(m.name)} · Gemini-3.7-Flash${r ? ` &nbsp;${resultBadge(r)} <span class="res-why">${esc(r.reason)}</span>` : ""}`;
    };
    // clicking a level thumbnail plays that clip from the start in the main view
    panel.querySelectorAll(".mg-lv").forEach((b) => b.addEventListener("click", () => {
      const l = b.dataset.lv;
      if (b.getAttribute("aria-selected") === "true") {
        const v = media.querySelector("video");
        if (v) { v.currentTime = 0; v.play().catch(() => {}); }
        return;
      }
      const path = `static/videos/minigames/${m.id}_lv${l}.mp4`;
      media.dataset.video = path;
      media.dataset.label = `${m.abbr} · Lv.${l}`;
      const v = media.querySelector("video");
      if (v) { v.src = vurl(path); v.preload = "auto"; v.play().catch(() => {}); }   // swap in place, no HEAD round-trip
      else hydrateMedia(media);
      select(l);
    }));
    select(1);
  };
  tabs.onclick = (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.id); };
  show(list[0].id);
}

// ---------- small horizontal bar charts (Elo, ablation) ----------
function hbars(el, rows, { min = 0, max, fmt = (v) => v }) {
  el.innerHTML = rows.map((r) => {
    const w = Math.max(2, ((r.v - min) / (max - min)) * 100);
    return `<div class="hbar${r.hl ? " hl" : ""}"><span class="lbl" title="${esc(r.k)}">${esc(r.k)}</span><span class="track"><span class="fill" style="width:${w}%"></span></span><span class="v">${fmt(r.v)}</span></div>`;
  }).join("");
}
function renderCharts() {}   // Elo / ablation panels removed from the page (2026-11-23)

// ---------- chrome: theme, reveal, active nav ----------
function teaserChapters() {
  const box = document.querySelector(".hero-media.player");
  if (!box) return;
  const list = box.querySelector(".pl-list");
  const btns = [...box.querySelectorAll(".pl-item[data-t]")];
  const times = btns.map((b) => parseFloat(b.dataset.t));
  let cur = -1;
  const keepVisible = (el) => {                      // scroll inside the playlist only, never the page
    const vertical = list.scrollHeight > list.clientHeight + 1;
    if (vertical) {
      const top = el.offsetTop - list.offsetTop, h = el.offsetHeight;
      if (top < list.scrollTop || top + h > list.scrollTop + list.clientHeight)
        list.scrollTo({ top: top - list.clientHeight / 2 + h / 2, behavior: "smooth" });
    } else if (list.scrollWidth > list.clientWidth + 1) {
      list.scrollTo({ left: el.offsetLeft - list.clientWidth / 2 + el.offsetWidth / 2, behavior: "smooth" });
    }
  };
  const update = (t, dur) => {
    let i = 0;
    while (i + 1 < times.length && times[i + 1] <= t + 0.05) i++;
    if (i !== cur) {
      cur = i;
      btns.forEach((b, j) => b.classList.toggle("active", j === i));
      keepVisible(btns[i]);
    }
    const end = i + 1 < times.length ? times[i + 1] : (dur || times[i] + 1);
    const p = Math.min(1, Math.max(0, (t - times[i]) / (end - times[i])));
    btns[i].querySelector(".pl-prog").style.transform = `scaleX(${p})`;
  };
  btns.forEach((b, i) => b.addEventListener("click", () => {
    const v = box.querySelector("video");
    if (!v) return;
    const go = () => { v.currentTime = times[i]; v.play().catch(() => {}); update(times[i], v.duration); };
    v.readyState >= 1 ? go() : v.addEventListener("loadedmetadata", go, { once: true });
    const r = box.getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight * 0.5) box.scrollIntoView({ behavior: "smooth", block: "center" });
  }));
  // timeupdate doesn't bubble; capture phase covers the <video> injected later by hydrateMedia
  box.addEventListener("timeupdate", (e) => update(e.target.currentTime, e.target.duration), true);
  update(0);
}

// ---------- full games: one tab per backbone model ----------
// engine team colours per format (same for every model): you / allied AIs / enemy AIs
const TEAM_COLORS = {
  duel: [["You", ["Green"]], ["Enemy", ["Red"]]],
  sym: [["You", ["Green"]], ["Ally", ["Cyan"]], ["Enemy", ["Red", "Yellow"]]],
  asym: [["You", ["Green"]], ["Ally", ["Cyan", "Purple"]], ["Enemy", ["Red", "Yellow", "Orange"]]],
  ffa: [["You", ["Blue"]], ["Enemy", ["Red", "Green", "Yellow"]]],
};
const teamLegend = (key) => `<span class="team-legend">${TEAM_COLORS[key].map(([who, cols]) =>
  `<span class="tl-group"><span class="tl-who">${who}</span>${cols.map((c) => `<span class="tl-dot tl-${c.toLowerCase()}"></span>${c}`).join(" ")}</span>`).join("")}</span>`;
const FG = [
  ["duel", "Duel", "1v1", "BarR 1.1"], ["sym", "Symmetric Team", "2v2", "Great Divide V1"],
  ["asym", "Asymmetric Team", "3v4", "Wanderlust 2.1"], ["ffa", "Free-for-All", "1v1v1v1", "Cirolata 1.03"],
];
function renderFullGames(models) {
  const tabs = $("#fg-models"), grid = $("#fg-grid");
  if (!tabs || !grid || !models?.length) return;
  tabs.innerHTML = models.map((m, i) => {
    const n = Object.values(m.games).filter(Boolean).length;
    return `<button role="tab" data-slug="${m.slug}" aria-selected="${i === 0}">${esc(m.name)}<small>${n}/4 matches</small></button>`;
  }).join("");
  const show = (slug) => {
    const m = models.find((x) => x.slug === slug);
    tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", b.dataset.slug === slug));
    grid.innerHTML = FG.map(([key, title, fmt, map]) => {
      const g = m.games[key];
      const media = g
        ? `<div class="media dark" data-video="${g.video}" data-label="${esc(title)} · ${esc(m.name)}"></div>`
        : `<div class="media dark" data-label="${esc(title)} · ${esc(m.name)} — recording in progress"></div>`;
      const res = g ? ` · ${resultBadge({ win: g.win })}${["Victory", "Defeat"].includes(g.label) ? "" : ` <span class="res-why">${esc(g.label)}</span>`} <span class="res-why">at ${g.clock}</span>` : "";
      const hl = g?.highlight ? ` · 1-min highlights` : "";
      return `<figure>${media}<figcaption><b>${esc(title)}</b> · ${fmt} · ${esc(map)}, Lv.1${res}${hl}${teamLegend(key)}</figcaption></figure>`;
    }).join("");
    hydrateAll(grid);
  };
  tabs.onclick = (e) => { const b = e.target.closest("button"); if (b) show(b.dataset.slug); };
  show(models[0].slug);
}

// ---------- generation pipeline walkthrough (paper Fig. 3 parts + Fig. 22 example) ----------
const GW_QUERY = "Make a scenario where a fragile builder must be escorted through dangerous territory to a friendly outpost and protected while it works. I want to assess whether the agent can balance keeping the builder close to protection with clearing or avoiding threats along the route.";
const GW = [
  { id: "overview", num: "", title: "Overview", img: "overview",
    desc: "The project manager (PM) routes a free-form query through four role-specialized stages, retrieves validation rubrics before every check, and rolls back to the responsible stage on failure. Pick a stage to see what it produced for one example query.",
    cards: [["user", "User", "query", [["quote", GW_QUERY]]]] },
  { id: "s1", num: "1", title: "Scenario brief", img: "s1",
    desc: "The designer talks with the user to pin down composition, enemy behavior and win/loss conditions. If the knowledge database already holds a matching design, the pipeline jumps to Stage 4.",
    cards: [
      ["designer", "Designer", "scenario brief", [["text", "An escort detachment (skirmishers and raiders) and one slow, fragile construction unit start at a staging area and cross the rugged terrain of Avalanche."],
        ["chips", ["Map · Avalanche 3.4", "Spatial-temporal reasoning 5", "Opponent modeling 5"]]]],
      ["pm", "Project Manager", "retrieve & route", [["kv", "GDD from DB", "None — nothing similar stored yet"], ["kv", "Rubric", "Escort scenarios: defeat conditions tracking allied loss must …"], ["route", "Continue to Stage 2"]]],
    ] },
  { id: "s2", num: "2", title: "Game design doc", img: "s2",
    desc: "The brief becomes a GDD that fixes the focal demand, the game rules (mechanics) and a checklist for the final game; the analyst validates it against the selected rubrics.",
    cards: [
      ["designer", "Designer", "GDD", [["kv", "Objective", "Escort a fragile Construction Bot and the Commander through patrol-infested corridors to a vulnerable allied outpost."],
        ["mono", ["disable_radar_tech", "outpost_patrol_circuit", "converging_wave_assault"]],
        ["kv", "End conditions", "Win: hold 180 s with the builder and the ally alive · Lose: Commander, builder or ally lost"]]],
      ["analyst", "Analyst", "rubric check", [["checks", ["Rubric A", "Rubric B"]]]],
      ["pm", "Project Manager", "retrieve rules", [["kv", "Reused from DB", "outpost_patrol_circuit, converging_wave_assault"]]],
    ] },
  { id: "s3", num: "3", title: "Rule set", img: "s3",
    desc: "The developer writes the missing rules as Lua gadgets with simulation tests, reusing stored rules where possible; the analyst checks each rule against its tests and rubrics.",
    cards: [
      ["developer", "Developer", "new rule · disable_radar_tech.lua", [["code", 'function gadget:AllowCommand(uID, dID, team, cmdID, ...)\n  if team == targetTeam and restricted[-cmdID] then\n    blocked = blocked + 1\n    sp.SetGameRulesParam("scenario_flag_radar_blocked", blocked)\n    return false   -- no radar for the player\n  end\n  return true\nend']]],
      ["analyst", "Analyst", "rubric & code check", [["checks", ["Rubric A", "Rubric B", "Test passed"]]]],
    ] },
  { id: "s4", num: "4", title: "Game finalization", img: "s4",
    desc: "The developer assembles the executable game script; the analyst plays it in simulation against tests, rubrics and the GDD checklist. Accepted games are scaled to three difficulty levels.",
    cards: [
      ["developer", "Developer", "game script", [["code", '{ "information": {\n    "description": "Escort your fragile Construction Bot ...",\n    "match_format": "2v1", "time_limit": 180,\n    "map_name": "Avalanche 3.4" },\n  "customize": { "disable_radar_tech": {...}, ... } }']]],
      ["analyst", "Analyst", "simulation test", [["checks", ["Checklist A", "B", "C", "D"]], ["accept", "Accept · Lv.1 / Lv.2 / Lv.3"]]],
    ] },
  { id: "games", num: "▶", title: "Generated games", img: "games",
    desc: "Each accepted game is a playable diagnostic scenario at three difficulty levels, ready for any VLM agent. The explorer below plays the games the pipeline built from free-form queries.",
    cards: [["pm", "Project Manager", "output", [["kv", "Example", "Escort the Builder · 2v1 · Avalanche 3.4 · 180 s"], ["kv", "Levels", "Lv.1 / Lv.2 / Lv.3, scaled from the validated script"]]]] },
  { id: "evolve", num: "↻", title: "Self-evolution", img: "evolve",
    desc: "After each success the PM reviews its own history, including failed attempts. Validated GDDs and rule sets go into the shared knowledge database, so matching requests skip stages later.",
    cards: [["pm", "Project Manager", "knowledge DB update", [["kv", "+ GDD", "Radar-blind builder escort"], ["kv", "+ Rule", "disable_radar_tech"], ["kv", "+ Rubric", "Escort-and-fortify: delay destination waves past …"]]]] },
  { id: "rubrics", num: "≡", title: "Hierarchical rubrics", img: "rubrics",
    desc: "Rubrics live in a two-level hierarchy (category → rubric). Each stage pulls only the relevant categories, and retrospective analysis updates them, so validation experience accumulates per category.",
    cards: [["pm", "Project Manager", "example rubrics", [["kv", "Unit placement", "Coordinates must lie inside the playable map on pathable terrain."],
      ["kv", "End condition", "Every unit referenced in an end condition must be placed for that team at start."],
      ["kv", "Rule lifecycle", "Gadgets pass their exact rule name as a literal to runtimeConfig.gadgetEnabled."]]]] },
];
function renderGenWalk() {
  const nav = $("#gw-steps"), img = $("#gw-img"), det = $("#gw-detail");
  if (!nav) return;
  nav.innerHTML = GW.map((s, i) => `<button role="tab" data-i="${i}" aria-selected="${i === 0}"><span class="gw-num">${s.num || "◎"}</span><span>${s.num && /\d/.test(s.num) ? `<small>Stage ${s.num}</small>` : ""}${esc(s.title)}</span></button>`).join("");
  const block = ([k, v]) => {
    if (k === "quote") return `<p class="gw-quote">${esc(v)}</p>`;
    if (k === "text") return `<p>${esc(v)}</p>`;
    if (k === "kv") return "";
    if (k === "chips") return `<div class="gw-chips">${v.map((c) => `<span class="gx-chip">${esc(c)}</span>`).join("")}</div>`;
    if (k === "mono") return `<div class="gw-chips">${v.map((c) => `<code>${esc(c)}</code>`).join("")}</div>`;
    if (k === "checks") return `<div class="gw-checks">${v.map((c) => `<span>✓ ${esc(c)}</span>`).join("")}</div>`;
    if (k === "accept") return `<span class="gw-accept">✓ ${esc(v)}</span>`;
    if (k === "route") return `<span class="gw-route">▸ ${esc(v)}</span>`;
    if (k === "code") return `<pre class="gw-code">${esc(v)}</pre>`;
    return "";
  };
  const blocks = (bs) => {
    const kv = bs.filter((b) => b[0] === "kv");
    return (kv.length ? `<dl class="gw-kv">${kv.map((b) => `<dt>${esc(b[1])}</dt><dd>${esc(b[2])}</dd>`).join("")}</dl>` : "") + bs.map(block).join("");
  };
  const show = (i) => {
    const s = GW[i];
    nav.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", b.dataset.i == i));
    const vid = $("#gw-vid"), isOv = s.img === "overview";
    if (vid) {
      vid.hidden = !isOv; img.hidden = isOv;
      if (isOv) { vid.currentTime = 0; vid.play().catch(() => {}); } else vid.pause();
    }
    img.src = `static/figures/gen_parts/${s.img}.png`;
    img.alt = `${s.title} (pipeline figure)`;
    img.parentElement.dataset.kind = s.img;
    det.innerHTML = `<h3>${s.num && /\d/.test(s.num) ? `Stage ${s.num} · ` : ""}${esc(s.title)}</h3><p class="gw-desc">${esc(s.desc)}</p>` +
      s.cards.map(([icon, role, act, bs]) => `<div class="gw-card"><div class="gw-card-head"><img src="static/img/roles/${icon}.png" alt=""><b>${esc(role)}</b><span>${esc(act)}</span></div>${blocks(bs)}</div>`).join("");
  };
  nav.onclick = (e) => { const b = e.target.closest("button"); if (b) show(+b.dataset.i); };
  nav.onkeydown = (e) => {
    const cur = +nav.querySelector('[aria-selected="true"]').dataset.i;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); show(Math.min(GW.length - 1, cur + 1)); nav.children[Math.min(GW.length - 1, cur + 1)].focus(); }
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); show(Math.max(0, cur - 1)); nav.children[Math.max(0, cur - 1)].focus(); }
  };
  show(0);
  const vid = $("#gw-vid");      // only play the overview while it is on screen
  if (vid && "IntersectionObserver" in window) {
    new IntersectionObserver((es) => es.forEach((e) => {
      if (vid.hidden) return;
      if (e.isIntersecting) vid.play().catch(() => {}); else vid.pause();
    }), { threshold: 0.25 }).observe(vid);
  }
}

// ---------- generated-game explorer ----------
function renderGenerated(list) {
  const box = $("#gx-list"), media = $("#gx-media"), detail = $("#gx-detail");
  if (!box || !list?.length) return;
  const items = [...list].sort((a, b) => (b.has_video - a.has_video));
  box.innerHTML = items.map((g) => `
    <button class="gx-item" role="option" aria-selected="false" data-id="${g.id}">
      <span class="gx-thumb">${g.has_video ? `<img src="static/img/generated/${g.id}.jpg" alt="" loading="lazy">` : `<span class="gx-pending">Recording</span>`}</span>
      <span class="gx-text">
        <span class="gx-title">${esc(g.title)}</span>
        <span class="gx-sit">${esc(g.situation)}</span>
      </span>
    </button>`).join("");
  const select = (id) => {
    const g = list.find((x) => x.id === id);
    box.querySelectorAll(".gx-item").forEach((b) => b.setAttribute("aria-selected", b.dataset.id === id));
    const path = `static/videos/generated/${g.id}.mp4`;
    media.dataset.label = `${g.title} · video not recorded yet`;
    if (g.has_video) {
      media.dataset.video = path;
      const v = media.querySelector("video");
      if (v) { v.src = vurl(path); v.preload = "auto"; v.play().catch(() => {}); } else hydrateMedia(media);
    } else {
      delete media.dataset.video;
      hydrateMedia(media);
    }
    const mins = g.time_limit >= 60 ? `${Math.floor(g.time_limit / 60)}:${String(g.time_limit % 60).padStart(2, "0")}` : `${g.time_limit}s`;
    detail.innerHTML = `
      ${g.result ? `<div class="gx-result ${g.result.win ? "win" : "loss"}">${resultBadge(g.result)}<span>${esc(g.result.reason)}</span><span class="res-model">RTSGameAgent · Gemini-3.7-Flash · ${esc(g.tier)}</span></div>` : ""}
      <div class="gx-block gx-query"><h4>Query</h4><p>${esc(g.query)}</p>
        <div class="gx-meta"><span class="gx-chip">${esc(g.map)}</span><span class="gx-chip">${esc(g.format)}</span><span class="gx-chip">time limit ${mins}</span><span class="gx-chip">fog-of-war ${g.fog_of_war ? "on" : "off"}</span></div></div>
      <div class="gx-block gx-conds"><h4>End conditions</h4>
        <div class="gx-cond big"><span class="gx-cond-row win"><b>Win</b>${esc(g.win_if)}</span><span class="gx-cond-row lose"><b>Lose</b>${esc(g.lose_if)}</span></div></div>
      <div class="gx-block"><h4>Scenario briefing (generated)</h4><p>${esc(g.objective)}</p></div>
      <div class="gx-block"><h4>Generated rules</h4><ul class="gx-rules">${g.rules.map((r) => `<li><code>${esc(r.name)}</code><br>${esc(r.summary)}</li>`).join("") || "<li>No custom rules</li>"}</ul></div>`;
  };
  box.onclick = (e) => { const b = e.target.closest(".gx-item"); if (b) select(b.dataset.id); };
  select(items[0].id);
}

function chrome() {
  $("#theme-btn").onclick = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  };
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.08 });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
  const links = [...document.querySelectorAll(".nav nav a")];
  const spy = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${e.target.id}`));
  }), { rootMargin: "-45% 0px -50% 0px" });
  links.forEach((a) => { const s = document.querySelector(a.getAttribute("href")); if (s) spy.observe(s); });
}

(async () => {
  chrome();
  teaserChapters();
  renderCharts();
  renderGenWalk();
  try {
    const [site, mgs, lb] = await Promise.all([loadJSON("data/site.json"), loadJSON("data/minigames.json"), loadJSON("data/leaderboard.json")]);
    await configureVideos(site);    // must precede any hydration: decides local vs remote URLs
    document.querySelectorAll("a[data-vlink]").forEach((el) => { el.href = vurl(el.dataset.vlink); });
    hydrateAll();
    renderSite(site);
    const clipRes = await loadJSON("data/clip_results.json").catch(() => ({}));
    renderMinigames(mgs, lb, clipRes);
    loadJSON("data/generated.json").then(renderGenerated).catch((e) => console.error(e));
    loadJSON("data/model_fullgames.json").then(renderFullGames).catch((e) => console.error(e));
  } catch (e) {
    console.error(e);
    hydrateAll();
    document.body.insertAdjacentHTML("afterbegin", `<div style="padding:10px 16px;background:#fff4e6;color:#c2410c">Could not load data/*.json — serve this folder over HTTP (python3 -m http.server).</div>`);
  }
})();
