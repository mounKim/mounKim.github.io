// Leaderboard driven by data/leaderboard.json.
//   boards  -> which task set (full games / mini-games); tasks become columns
//   tracks  -> which comparison (VLM backbones / agent harnesses)
//   entries -> one row per model, scores[board][task] = [Lv.1, Lv.2, Lv.3]
// New models: scripts/add_result.py (rows with source != "paper" get a NEW badge).

(() => {
  // VLM-backbone comparison only (agent harnesses and the human row are not shown on the page)
  const state = { board: "full", track: "vlm", level: "avg", sortKey: "avg", desc: true };
  let LB, VIDEOS = { full: {}, mini: {} };
  const FULL_KEY = { duel: "duel", symmetric: "sym", asymmetric: "asym", ffa: "ffa" };

  // recorded matches -> ▶ links: full games (Lv.1, every recorded model), mini-games (Gemini, Lv.1-3)
  function videoFor(model, task) {
    const lv = state.level === "avg" ? "1" : state.level;
    const label = LB.boards.find((b) => b.id === state.board).tasks.find((t) => t.id === task)?.label || task;
    if (state.board === "full") {
      if (lv !== "1") return null;
      const g = VIDEOS.full[model]?.[FULL_KEY[task]];
      return g ? { src: g.video, title: `${model} · ${label} · Lv.1`, note: `${g.win ? "Victory" : g.label} at ${g.clock} · 1-min highlights` } : null;
    }
    if (model !== "Gemini-3.7-Flash") return null;
    const r = VIDEOS.mini[`${task}_lv${lv}`];
    return { src: `static/videos/minigames/${task}_lv${lv}.mp4`, title: `${model} · ${label} · Lv.${lv}`,
             note: r ? `${r.win ? "Victory" : "Defeat"} · ${r.reason}` : "" };
  }

  const mean = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const taskScore = (e, task) => {
    const arr = e.scores[state.board]?.[task];
    if (!arr) return null;
    return state.level === "avg" ? mean(arr) : arr[Number(state.level) - 1] ?? null;
  };
  const fmt = (v) => (v == null ? "–" : v.toFixed(2));

  function rowsFor() {
    const board = LB.boards.find((b) => b.id === state.board);
    const rows = LB.entries
      .filter((e) => e.track === state.track && e.scores[state.board])
      .map((e) => {
        const vals = Object.fromEntries(board.tasks.map((t) => [t.id, taskScore(e, t.id)]));
        return { e, vals, avg: mean(Object.values(vals)) };
      });
    const k = state.sortKey, s = state.desc ? -1 : 1;
    const get = (r) => (k === "avg" ? r.avg : r.vals[k]);
    rows.sort((a, b) => {
      const x = get(a), y = get(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return s * (x - y) || (b.avg ?? 0) - (a.avg ?? 0);
    });
    return { board, rows };
  }

  // rank-1 / rank-2 values per column (ties share the mark)
  function podium(rows, key) {
    const vs = [...new Set(rows.map((r) => (key === "avg" ? r.avg : r.vals[key])).filter((v) => v != null && v > 0))].sort((a, b) => b - a);
    return { first: vs[0], second: vs[1] };
  }

  function render() {
    const { board, rows } = rowsFor();
    const cols = [...board.tasks.map((t) => t.id), "avg"];
    const marks = Object.fromEntries(cols.map((c) => [c, podium(rows, c)]));

    const th = (key, inner) => `<th data-k="${key}" class="${state.sortKey === key ? "sorted" : ""}" aria-sort="${state.sortKey === key ? (state.desc ? "descending" : "ascending") : "none"}">${inner}${state.sortKey === key ? (state.desc ? " ▾" : " ▴") : ""}</th>`;
    const head = `<thead><tr><th>#</th><th>${state.track === "agent" ? "Agent" : "Model"}</th>` +
      board.tasks.map((t) => th(t.id, `<img src="${t.icon}" alt="">${t.label}<small>${t.sub}</small>`)).join("") +
      th("avg", `Avg<small>${state.level === "avg" ? "all levels" : "Lv." + state.level}</small>`) + `</tr></thead>`;

    const cell = (v, key, cls = "cell", model = null) => {
      const m = marks[key];
      const tag = v != null && v > 0 ? (v === m.first ? " best" : v === m.second ? " second" : "") : "";
      const vid = model && key !== "avg" ? videoFor(model, key) : null;
      const btn = vid ? `<button class="lb-play" type="button" title="Watch: ${vid.title}" aria-label="Watch ${vid.title}"
        data-src="${vid.src}" data-title="${vid.title}" data-note="${vid.note}"></button>` : "";
      return `<td class="${cls}${tag}"><span>${fmt(v)}</span>${btn}</td>`;
    };
    const badges = (e) =>
      (e.ours ? '<span class="badge ours">OURS</span>' : "") +
      (e.open_weight ? '<span class="badge open">open</span>' : "") +
      (e.source && e.source !== "paper" ? '<span class="badge new">NEW</span>' : "");
    const sub = (e) => (state.track === "agent" ? e.org : `${e.org}`);

    const body = rows.map((r, i) =>
      `<tr class="${r.e.ours || (state.track === "vlm" && r.e.name === "Gemini-3.7-Flash") ? "ours" : ""}"><td class="rank">${i + 1}</td>` +
      `<td class="model">${r.e.name}${badges(r.e)}<small>${sub(r.e)}</small></td>` +
      board.tasks.map((t) => cell(r.vals[t.id], t.id, "cell", r.e.name)).join("") + cell(r.avg, "avg", "cell avg") + `</tr>`).join("");

    const table = document.getElementById("lb-table");
    table.innerHTML = head + `<tbody>${body}</tbody>`;
    table.querySelectorAll(".lb-play").forEach((b) => (b.onclick = () => openPlayer(b.dataset)));
    table.querySelectorAll("th[data-k]").forEach((h) => (h.onclick = () => {
      if (state.sortKey === h.dataset.k) state.desc = !state.desc; else { state.sortKey = h.dataset.k; state.desc = true; }
      render();
    }));

    const track = LB.tracks.find((t) => t.id === state.track);
    document.getElementById("lb-note").textContent = `${LB.metric} · ${track.note}. ▶ plays a recorded match.`;
  }

  function seg(el, items, key) {
    el.innerHTML = items.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${state[key] === v}">${l}</button>`).join("");
    el.onclick = (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state[key] = b.dataset.v;
      el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      if (key === "board") state.sortKey = "avg";
      render();
    };
  }

  // modal player for ▶ links (no browser dialogs)
  function openPlayer({ src, title, note }) {
    let dlg = document.getElementById("lb-player");
    if (!dlg) {
      dlg = document.createElement("div");
      dlg.id = "lb-player";
      dlg.innerHTML = `<div class="lbp-box" role="dialog" aria-modal="true"><div class="lbp-head"><div><b class="lbp-title"></b><span class="lbp-note"></span></div>
        <button type="button" class="lbp-close" aria-label="Close">×</button></div><video controls playsinline></video></div>`;
      document.body.appendChild(dlg);
      const close = () => { dlg.classList.remove("open"); dlg.querySelector("video").pause(); };
      dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest(".lbp-close")) close(); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && dlg.classList.contains("open")) close(); });
    }
    dlg.querySelector(".lbp-title").textContent = title;
    dlg.querySelector(".lbp-note").textContent = note || "";
    const v = dlg.querySelector("video");
    v.src = typeof vurl === "function" ? vurl(src) : src;
    dlg.classList.add("open");
    v.play().catch(() => {});
  }

  Promise.all([
    fetch("data/model_fullgames.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => []),
    fetch("data/clip_results.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => ({})),
  ]).then(([models, clips]) => {
    for (const m of models) VIDEOS.full[m.name] = m.games;
    VIDEOS.mini = clips;
    if (LB) render();
  });

  fetch("data/leaderboard.json", { cache: "no-cache" }).then((r) => r.json()).then((data) => {
    LB = data;
    seg(document.getElementById("lb-board"), data.boards.map((b) => [b.id, b.title]), "board");
    seg(document.getElementById("lb-level"), [["avg", "Avg"], ...data.levels.map((l) => [String(l), `Lv.${l}`])], "level");
    render();
  }).catch((e) => console.error("leaderboard", e));
})();
