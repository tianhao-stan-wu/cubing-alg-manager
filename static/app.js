/* Cubing Algorithm Manager - web interface. Plain JavaScript, no build step. */
(function () {
  "use strict";
 
  const DIAGRAM_LABELS = { f2l: "F2L (3D view)", oll: "OLL (top, yellow only)", ll: "Last layer (top, full colours)" };
  const VIEWS = { FR: "Front-right", FL: "Front-left", BL: "Back-left", BR: "Back-right" };
 
  let db = { sets: [], cases: [] };
  let info = {};
  // Read-only website mode: the page sets window.ALG_DATA_URL to a published JSON file
  // (see index.html in the project folder). Visitors can browse and export, not edit.
  const READ_ONLY = typeof window.ALG_DATA_URL === "string";
  if (READ_ONLY) document.body.classList.add("read-only");
  const ui = { mainSelect: false, mainPicked: new Set(), groupFilter: {}, importRows: null, importSource: "", importTab: "file", mainSet: "", tempView: {} };
 
  // ---------------- helpers ----------------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || naturalCompare(a.name, b.name);
  function naturalCompare(a, b) {
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
  }
 
  async function api(method, path, body) {
    if (READ_ONLY) {
      if (method === "GET" && path === "db") {
        const r = await fetch(window.ALG_DATA_URL, { cache: "no-cache" });
        if (!r.ok) throw new Error(`Could not load the algorithms (${r.status})`);
        return r.json();
      }
      if (method === "GET" && path === "info") return {};
      throw new Error("This is a view-only copy. Changes can only be made in the app on the owner's computer.");
    }
    const res = await fetch("/api/" + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
    return data;
  }
 
  async function reload() {
    db = await api("GET", "db");
  }
 
  /** Run a change, reload the database, re-render, and show errors as a toast. */
  async function act(fn, okMessage) {
    try {
      const result = await fn();
      await reload();
      render();
      if (okMessage) toast(okMessage);
      return result;
    } catch (e) {
      toast(e.message, true);
      throw e;
    }
  }
 
  let toastTimer;
  function toast(msg, isError) {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "show" + (isError ? " error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.className = ""), isError ? 5000 : 2200);
  }
 
  const setById = (id) => db.sets.find((s) => s.id === id);
  const SLOT_ORDER = ["FR", "FL", "BL", "BR"];
  const fourSidedSet = (setId) => {
    const set = setById(setId) || {};
    return set.id === "4sf2l" || /four|4.?sided/i.test(set.name || "");
  };
  /** Four-Sided F2L is sorted by group (F2L 1, F2L 2, ... F2L 41), then FR, FL, BL, BR. */
  const byFourSided = (a, b) => {
    const slot = (c) => { const i = SLOT_ORDER.indexOf(String(c.name).trim().toUpperCase()); return i < 0 ? 99 : i; };
    return naturalCompare(a.group || "~", b.group || "~") || slot(a) - slot(b) || byOrder(a, b);
  };
  const casesOf = (setId) => db.cases.filter((c) => c.set === setId).sort(fourSidedSet(setId) ? byFourSided : byOrder);
  const mainAlg = (c) => c.algs.find((a) => a.main); // first starred (Learning) alg
  const learningAlgs = (c) => c.algs.filter((a) => a.main);
  const refAlg = (c) => mainAlg(c) || c.algs[0];
  const kindOf = (c) => (setById(c.set) || {}).diagram || "ll";
  /**
   * Four-Sided F2L: a case named FR, FL, BL or BR is always drawn with the pair in that slot.
   * (The view buttons can still turn it for a quick look; that is not saved.)
   */
  const isFourSided = (c) => fourSidedSet(c.set);
  const nameSlot = (c) => {
    const n = String(c.name || "").trim().toUpperCase();
    return isFourSided(c) && VIEWS[n] ? n : "";
  };
  const viewOf = (c) => ui.tempView[c.id] || nameSlot(c) || c.view || "";
  const caseInfo = (c, alg) => ({ setup: c.setup, alg: alg || (refAlg(c) || {}).alg || "", view: viewOf(c) });
  const groupsOf = (setId) => {
    const g = [];
    for (const c of casesOf(setId)) if (c.group && !g.includes(c.group)) g.push(c.group);
    return g;
  };
  function diagram(c, size, alg) {
    const inf = caseInfo(c, alg);
    if (!inf.setup && !inf.alg) return Cube.placeholderSVG(size, "+");
    return Cube.diagram(kindOf(c), inf, size);
  }
  function moveCountLabel(alg) {
    const n = Cube.moveCount(alg);
    return n == null ? "" : `${n} move${n === 1 ? "" : "s"}`;
  }
 
  // ---------------- modal ----------------
  function modal(title, bodyHTML, { onMount, wide } = {}) {
    const root = $("#modal-root");
    root.innerHTML = `<div class="modal-backdrop"><div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close title="Close">✕</button></div>
      <div class="modal-body">${bodyHTML}</div></div></div>`;
    const close = () => (root.innerHTML = "");
    $(".modal-backdrop", root).addEventListener("mousedown", (e) => { if (e.target.classList.contains("modal-backdrop")) close(); });
    $$("[data-close]", root).forEach((b) => b.addEventListener("click", close));
    const first = $("input, textarea, select", root);
    if (first) setTimeout(() => first.focus(), 30);
    if (onMount) onMount($(".modal", root), close);
    return close;
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("#modal-root").innerHTML = ""; });
 
  function confirmBox(message, okLabel = "Delete") {
    return new Promise((resolve) => {
      modal("Are you sure?", `<p>${esc(message)}</p>
        <div class="actions"><button class="btn" data-close>Cancel</button><button class="btn danger" id="confirm-ok">${esc(okLabel)}</button></div>`, {
        onMount: (m, close) => {
          $("#confirm-ok", m).addEventListener("click", () => { close(); resolve(true); });
          $$("[data-close]", m).forEach((b) => b.addEventListener("click", () => resolve(false)));
        },
      });
    });
  }
 
  // ---------------- sidebar ----------------
  function renderSidebar(route) {
    const active = (h) => (location.hash === h || route.startsWith(h.slice(1)) ? "active" : "");
    const sets = db.sets.map((s) => {
      const cases = casesOf(s.id);
      const n = cases.reduce((t, c) => t + c.algs.length, 0);
      return `<a class="nav-item ${location.hash === "#/set/" + s.id ? "active" : ""}" href="#/set/${esc(s.id)}">
        <span>${esc(s.name)}</span><span class="count" title="${cases.length} cases, ${n} algorithms">${cases.length}</span></a>`;
    }).join("");
    const mains = db.cases.filter(mainAlg).length;
    $("#sidebar").innerHTML = `
      <div class="nav-title">Algorithm sets</div>
      ${sets}
      ${READ_ONLY ? "" : '<button class="nav-item add" id="add-set">+ New set</button>'}
      <div class="nav-title">${READ_ONLY ? "Algorithms" : "My algorithms"}</div>
      <a class="nav-item ${active("#/main")}" href="#/main"><span>★ ${"Learning"}</span><span class="count">${mains}</span></a>
      <div class="nav-title">Data</div>
      ${READ_ONLY ? "" : `<a class="nav-item ${active("#/import")}" href="#/import"><span>Import</span></a>`}
      <a class="nav-item ${active("#/export")}" href="#/export"><span>${READ_ONLY ? "Export" : "Export, publish &amp; backups"}</span></a>
      ${READ_ONLY ? `<div class="sidebar-foot">View-only copy${db.published ? `, updated ${esc(String(db.published).slice(0, 10))}` : ""}.</div>` : ""}`;
    const addSet = $("#add-set");
    if (addSet) addSet.addEventListener("click", () => setDialog());
  }
 
  function setDialog(set) {
    const opts = Object.entries(DIAGRAM_LABELS).map(([k, v]) => `<option value="${k}" ${set && set.diagram === k ? "selected" : ""}>${v}</option>`).join("");
    modal(set ? "Edit set" : "New algorithm set", `
      <form id="set-form" class="form">
        <label>Name<input name="name" required value="${esc(set ? set.name : "")}" placeholder="e.g. COLL, Winter Variation, My F2L tricks"></label>
        <label>Diagram style<select name="diagram">${set ? "" : '<option value="">Guess from name</option>'}${opts}</select></label>
        <div class="actions">
          ${set ? '<button type="button" class="btn danger left" id="del-set">Delete set</button>' : ""}
          <button type="button" class="btn" data-close>Cancel</button>
          <button class="btn primary">${set ? "Save" : "Create set"}</button>
        </div>
      </form>`, {
      onMount: (m, close) => {
        $("#set-form", m).addEventListener("submit", async (e) => {
          e.preventDefault();
          const f = new FormData(e.target);
          const body = { name: f.get("name"), diagram: f.get("diagram") || undefined };
          const s = await act(() => (set ? api("PATCH", "sets/" + set.id, body) : api("POST", "sets", body)), "Saved");
          close();
          location.hash = "#/set/" + s.id;
        });
        const del = $("#del-set", m);
        if (del) del.addEventListener("click", async () => {
          const n = casesOf(set.id).length;
          close();
          if (await confirmBox(`Delete the set "${set.name}" and its ${n} case(s)? A backup is kept in the backups folder.`)) {
            await act(() => api("DELETE", "sets/" + set.id), "Set deleted");
            location.hash = "#/";
          }
        });
      },
    });
  }
 
  // ---------------- case cards ----------------
  function caseCard(c, { showSet } = {}) {
    const m = mainAlg(c), r = refAlg(c);
    const alt = c.algs.length - (r ? 1 : 0);
    const set = setById(c.set);
    return `<a class="case-card" href="#/case/${c.id}">
      <div class="diagram">${diagram(c, 108)}</div>
      <div class="case-name">${esc(c.name)}${showSet && set ? ` <span class="pill">${esc(set.name)}</span>` : ""}</div>
      ${r ? `<div class="alg ${m ? "" : "faded"}">${m ? '<span class="star on">★</span> ' : ""}${esc(r.alg)}</div>` : '<div class="alg faded">No algorithms yet</div>'}
      ${alt > 0 ? `<div class="alt-count">+${alt} alternative${alt === 1 ? "" : "s"}</div>` : ""}
    </a>`;
  }
 
  // ---------------- pages ----------------
  function pageHome() {
    const total = db.cases.reduce((t, c) => t + c.algs.length, 0);
    const cards = db.sets.map((s) => {
      const cases = casesOf(s.id);
      const sample = cases.find(refAlg);
      return `<a class="set-card" href="#/set/${esc(s.id)}">
        <div class="diagram">${sample ? diagram(sample, 90) : Cube.placeholderSVG(90, "")}</div>
        <div><div class="case-name">${esc(s.name)}</div>
        <div class="muted">${cases.length} case${cases.length === 1 ? "" : "s"} · ${cases.filter(mainAlg).length} learning</div></div></a>`;
    }).join("");
    return `<div class="page-head"><h1>${READ_ONLY ? "3x3 algorithms" : "Your 3x3 algorithms"}</h1></div>
      ${total === 0 && !READ_ONLY ? `<div class="callout"><b>Welcome!</b> Your database is empty. Open a set on the left and press
        <b>+ Add case</b>, or go to <a href="#/import">Import</a> to bring in algorithms from a CSV/JSON file, pasted text or a web page.</div>` : ""}
      <div class="set-grid">${cards}</div>`;
  }
 
  function pageSet(id) {
    const s = setById(id);
    if (!s) return `<p>Set not found. <a href="#/">Back</a></p>`;
    const cases = casesOf(id);
    const groups = groupsOf(id);
    const filter = ui.groupFilter[id] || "";
    const chips = groups.length ? `<div class="chips">
        <button class="chip ${!filter ? "on" : ""}" data-group="">All (${cases.length})</button>
        ${groups.map((g) => `<button class="chip ${filter === g ? "on" : ""}" data-group="${esc(g)}">${esc(g)} (${cases.filter((c) => c.group === g).length})</button>`).join("")}
      </div>` : "";
    const sections = [];
    const order = groups.concat(cases.some((c) => !c.group) ? [""] : []);
    for (const g of order) {
      if (filter && g !== filter) continue;
      const list = cases.filter((c) => (c.group || "") === g);
      sections.push(`<section class="group">
        ${groups.length ? `<h2>${esc(g || "Ungrouped")}</h2>` : ""}
        <div class="case-grid">${list.map((c) => caseCard(c)).join("")}</div></section>`);
    }
    return `<div class="page-head">
        <h1>${esc(s.name)}</h1>
        ${READ_ONLY ? "" : `<div class="head-actions">
          <button class="btn" id="edit-set">Edit set</button>
          <button class="btn primary" id="add-case">+ Add case</button>
        </div>`}
      </div>
      ${chips}
      ${cases.length ? sections.join("") : READ_ONLY ? `<p class="muted">No cases in ${esc(s.name)} yet.</p>` : `<div class="callout">No cases in ${esc(s.name)} yet. Press <b>+ Add case</b> to create your first one, or <a href="#/import">import</a> a file.</div>`}`;
  }
 
  function mountSet(id) {
    const s = setById(id);
    if (!s) return;
    if (!READ_ONLY) {
      $("#edit-set").addEventListener("click", () => setDialog(s));
      $("#add-case").addEventListener("click", () => caseDialog(null, s.id));
    }
    $$(".chip").forEach((b) => b.addEventListener("click", () => { ui.groupFilter[id] = b.dataset.group; render(); }));
  }
 
  function caseDialog(c, setId) {
    const sid = c ? c.set : setId;
    const setOpts = db.sets.map((s) => `<option value="${esc(s.id)}" ${s.id === sid ? "selected" : ""}>${esc(s.name)}</option>`).join("");
    const nextNum = casesOf(sid).length + 1;
    const setName = (setById(sid) || {}).name || "Case";
    modal(c ? "Edit case" : "Add a case", `
      <form id="case-form" class="form">
        <div class="row2">
          <label>Set<select name="set">${setOpts}</select></label>
          <label>Group <span class="hint">(e.g. "Basic inserts", "T shapes")</span>
            <input name="group" list="group-list" value="${esc(c ? c.group : ui.groupFilter[sid] || "")}" autocomplete="off">
            <datalist id="group-list">${groupsOf(sid).map((g) => `<option value="${esc(g)}">`).join("")}</datalist></label>
        </div>
        <label>Case name<input name="name" required value="${esc(c ? c.name : `${setName} ${nextNum}`)}"></label>
        ${c ? "" : `<label>First algorithm <span class="hint">(optional, added to Learning)</span>
          <input name="alg" class="mono" placeholder="e.g. U R U' R'" autocomplete="off"><span class="validation" id="alg-valid"></span></label>`}
        <label>Setup moves <span class="hint">(optional: moves that create the case from solved. Leave empty to draw the case from the first starred algorithm.)</span>
          <input name="setup" class="mono" value="${esc(c ? c.setup : "")}" autocomplete="off"></label>
        <label>Notes<textarea name="notes" rows="2">${esc(c ? c.notes : "")}</textarea></label>
        <div class="actions">
          ${c ? '<button type="button" class="btn danger left" id="del-case">Delete case</button>' : ""}
          <button type="button" class="btn" data-close>Cancel</button>
          <button class="btn primary">${c ? "Save" : "Add case"}</button>
        </div>
      </form>`, {
      onMount: (m, close) => {
        const algInput = $("input[name=alg]", m);
        if (algInput) algInput.addEventListener("input", () => showValidity(algInput.value, $("#alg-valid", m)));
        $("#case-form", m).addEventListener("submit", async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.target));
          if (f.alg && Cube.parse(f.alg).error) return toast("The algorithm is not valid notation", true);
          const body = { set: f.set, group: f.group, name: f.name, setup: f.setup, notes: f.notes };
          if (!c && f.alg) body.algs = [{ alg: f.alg, main: true }];
          const saved = await act(() => (c ? api("PATCH", "cases/" + c.id, body) : api("POST", "cases", body)), c ? "Saved" : "Case added");
          close();
          if (!c) location.hash = "#/case/" + saved.id;
        });
        const del = $("#del-case", m);
        if (del) del.addEventListener("click", async () => {
          close();
          if (await confirmBox(`Delete "${c.name}" and its ${c.algs.length} algorithm(s)?`)) {
            await act(() => api("DELETE", "cases/" + c.id), "Case deleted");
            location.hash = "#/set/" + c.set;
          }
        });
      },
    });
  }
 
  function showValidity(alg, target) {
    if (!target) return;
    if (!alg.trim()) { target.textContent = ""; target.className = "validation"; return; }
    const p = Cube.parse(alg);
    target.textContent = p.error ? "⚠ " + p.error : `✓ ${moveCountLabel(alg)}`;
    target.className = "validation " + (p.error ? "bad" : "good");
  }
 
  function verifyBadge(c, alg) {
    const r = refAlg(c);
    if (!c.setup && (!r || r.alg === alg.alg)) return "";
    const ok = Cube.solvesCase(kindOf(c), caseInfo(c), alg.alg);
    if (ok === null) return '<span class="badge bad">invalid</span>';
    return ok
      ? '<span class="badge good" title="Checked: this algorithm solves the case shown (allowing a U turn before/after)">✓ solves case</span>'
      : '<span class="badge warn" title="This algorithm does not solve the case in the diagram. Check for a typo, or it may need a rotation.">⚠ different case?</span>';
  }
 
  function pageCase(id) {
    const c = db.cases.find((x) => x.id === id);
    if (!c) return `<p>Case not found. <a href="#/">Back</a></p>`;
    const s = setById(c.set) || { name: "?", diagram: "ll" };
    const siblings = casesOf(c.set);
    const i = siblings.indexOf(c);
    const prev = siblings[i - 1], next = siblings[i + 1];
    const algRows = c.algs.map((a, k) => `
      <li class="alg-row ${a.main ? "is-main" : ""}" data-id="${a.id}">
        ${READ_ONLY
          ? `<span class="star ${a.main ? "on" : ""}" title="${a.main ? "In Learning" : ""}">${a.main ? "★" : "☆"}</span>`
          : `<button class="star ${a.main ? "on" : ""}" data-act="main" title="${a.main ? "In Learning (click to remove from Learning)" : "Add to Learning"}">${a.main ? "★" : "☆"}</button>`}
        <div class="alg-body">
          <div class="alg mono">${esc(a.alg)}</div>
          <div class="alg-meta">
            <span class="muted">${moveCountLabel(a.alg)}</span>
            ${a.main ? '<span class="badge main">Learning</span>' : ""}
            ${verifyBadge(c, a)}
            ${(a.tags || []).map((t) => `<span class="pill">${esc(t)}</span>`).join("")}
          </div>
          ${a.notes ? `<div class="alg-notes">${esc(a.notes)}</div>` : ""}
        </div>
        <div class="row-actions">
          <button class="icon-btn" data-act="copy" title="Copy">⧉</button>
          ${READ_ONLY ? "" : `<button class="icon-btn" data-act="up" title="Move up" ${k === 0 ? "disabled" : ""}>↑</button>
          <button class="icon-btn" data-act="down" title="Move down" ${k === c.algs.length - 1 ? "disabled" : ""}>↓</button>
          <button class="icon-btn" data-act="edit" title="Edit">✎</button>
          <button class="icon-btn danger" data-act="delete" title="Delete">🗑</button>`}
        </div>
      </li>`).join("");
    const views = s.diagram === "f2l" ? `<div class="view-picker" title="Turn the cube so the case's slot is at this position">
        ${Object.entries(VIEWS).map(([k, v]) => `<button class="chip ${(viewOf(c) || Cube.caseSlot(caseInfo(c))) === k ? "on" : ""}" data-view="${k}" title="${v}">${k}</button>`).join("")}</div>` : "";
    return `
      <div class="crumbs"><a href="#/set/${esc(s.id)}">${esc(s.name)}</a>${c.group ? ` › <span>${esc(c.group)}</span>` : ""}</div>
      <div class="page-head">
        <h1>${esc(c.name)}</h1>
        <div class="head-actions">
          ${prev ? `<a class="btn" href="#/case/${prev.id}" title="${esc(prev.name)}">‹ Prev</a>` : ""}
          ${next ? `<a class="btn" href="#/case/${next.id}" title="${esc(next.name)}">Next ›</a>` : ""}
          ${READ_ONLY ? "" : '<button class="btn" id="edit-case">Edit case</button>'}
        </div>
      </div>
      <div class="case-layout">
        <div class="case-side">
          <div class="big-diagram">${diagram(c, 230)}</div>
          ${views}
          <div class="muted small">${c.setup ? `Setup: <span class="mono">${esc(c.setup)}</span>` : refAlg(c) ? "Picture drawn from the " + (mainAlg(c) ? "first starred" : "first") + " algorithm." : ""}</div>
          ${c.notes ? `<div class="case-notes">${esc(c.notes)}</div>` : ""}
        </div>
        <div class="case-algs">
          <h2>Algorithms <span class="muted">(${c.algs.length})</span></h2>
          ${c.algs.length ? `<ul class="alg-list">${algRows}</ul>` : `<p class="muted">No algorithms yet.${READ_ONLY ? "" : " Add one below."}</p>`}
          ${READ_ONLY ? "" : `<form id="add-alg" class="add-alg">
            <h3>Add an algorithm</h3>
            <div class="add-alg-row">
              <input name="alg" class="mono" placeholder="e.g. R U R' U' or (R U R')" autocomplete="off" required>
              <button class="btn primary">Add</button>
            </div>
            <div class="validation" id="new-valid"></div>
            <div class="row2">
              <input name="tags" placeholder="Tags, comma separated (optional)">
              <input name="notes" placeholder="Note (optional)">
            </div>
            <label class="check"><input type="checkbox" name="main" ${c.algs.length ? "" : "checked"}> Add to Learning</label>
          </form>`}
        </div>
      </div>`;
  }
 
  function mountCase(id) {
    const c = db.cases.find((x) => x.id === id);
    if (!c) return;
    if (READ_ONLY) {
      $$("[data-view]").forEach((b) => b.addEventListener("click", () => { ui.tempView[c.id] = b.dataset.view; render(); }));
      $$(".alg-row [data-act=copy]").forEach((b) => b.addEventListener("click", async () => {
        const a = c.algs.find((x) => x.id === b.closest(".alg-row").dataset.id);
        try { await navigator.clipboard.writeText(a.alg); toast("Copied"); } catch (err) { toast("Could not copy", true); }
      }));
      return;
    }
    $("#edit-case").addEventListener("click", () => caseDialog(c));
    $$("[data-view]").forEach((b) => b.addEventListener("click", () => {
      if (nameSlot(c)) { ui.tempView[c.id] = b.dataset.view; render(); return; } // named slot: just a quick look
      act(() => api("PATCH", "cases/" + c.id, { view: b.dataset.view }));
    }));
    const form = $("#add-alg");
    const input = $("input[name=alg]", form);
    input.addEventListener("input", () => {
      showValidity(input.value, $("#new-valid"));
      const v = $("#new-valid");
      if (input.value.trim() && !Cube.parse(input.value).error && (c.setup || refAlg(c))) {
        const ok = Cube.solvesCase(kindOf(c), caseInfo(c), input.value);
        v.textContent += ok ? " · solves this case" : " · does not solve the case shown";
        if (!ok) v.className = "validation warn";
      }
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      if (Cube.parse(f.get("alg")).error) return toast("That is not valid notation", true);
      await act(() => api("POST", `cases/${c.id}/algs`, {
        alg: f.get("alg"), tags: f.get("tags"), notes: f.get("notes"), main: !!f.get("main"),
      }), "Algorithm added");
      $("#add-alg input[name=alg]").focus();
    });
    $$(".alg-row").forEach((row) => {
      const a = c.algs.find((x) => x.id === row.dataset.id);
      $$("[data-act]", row).forEach((b) => b.addEventListener("click", async () => {
        const path = `cases/${c.id}/algs/${a.id}`;
        switch (b.dataset.act) {
          case "main": return act(() => api("PATCH", path, { main: !a.main }), a.main ? "Removed from Learning" : "Added to Learning");
          case "up": return act(() => api("PATCH", path, { move: -1 }));
          case "down": return act(() => api("PATCH", path, { move: 1 }));
          case "copy":
            try { await navigator.clipboard.writeText(a.alg); toast("Copied"); } catch (err) { toast("Could not copy", true); }
            return;
          case "edit": return algDialog(c, a);
          case "delete":
            if (await confirmBox(`Delete "${a.alg}"?`)) act(() => api("DELETE", path), "Deleted");
        }
      }));
    });
  }
 
  function algDialog(c, a) {
    modal("Edit algorithm", `
      <form id="alg-form" class="form">
        <label>Algorithm<input name="alg" class="mono" required value="${esc(a.alg)}" autocomplete="off"><span class="validation" id="edit-valid"></span></label>
        <label>Tags <span class="hint">(comma separated)</span><input name="tags" value="${esc((a.tags || []).join(", "))}"></label>
        <label>Notes<textarea name="notes" rows="2">${esc(a.notes)}</textarea></label>
        <div class="actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div>
      </form>`, {
      onMount: (m, close) => {
        const input = $("input[name=alg]", m);
        input.addEventListener("input", () => showValidity(input.value, $("#edit-valid", m)));
        $("#alg-form", m).addEventListener("submit", async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.target));
          await act(() => api("PATCH", `cases/${c.id}/algs/${a.id}`, f), "Saved");
          close();
        });
      },
    });
  }
 
  function pageMain() {
    const filter = ui.mainSet;
    const opts = `<option value="">All sets</option>` + db.sets.map((s) => `<option value="${esc(s.id)}" ${filter === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("");
    let html = "";
    for (const s of db.sets) {
      if (filter && s.id !== filter) continue;
      const cases = casesOf(s.id);
      const withMain = cases.filter(mainAlg);
      if (!withMain.length) continue;
      const groups = groupsOf(s.id);
      const order = groups.concat(withMain.some((c) => !c.group) ? [""] : []);
      html += `<section class="main-set"><h2>${esc(s.name)} <span class="muted">(${withMain.length}/${cases.length})</span></h2>`;
      for (const g of order) {
        const list = withMain.filter((c) => (c.group || "") === g);
        if (!list.length) continue;
        if (groups.length) html += `<h3>${esc(g || "Ungrouped")}</h3>`;
        html += `<div class="main-grid">${list.map((c) => `<a class="main-card${ui.mainSelect ? " selectable" : ""}${ui.mainPicked.has(c.id) ? " picked" : ""}" href="#/case/${c.id}" data-case="${c.id}">
            ${ui.mainSelect ? `<input type="checkbox" class="pick" ${ui.mainPicked.has(c.id) ? "checked" : ""} tabindex="-1">` : ""}
            <div class="diagram">${diagram(c, 84)}</div>
            <div><div class="case-name">${esc(c.name)}</div>${learningAlgs(c).map((a) => `<div class="alg mono">${esc(a.alg)}</div>`).join("")}</div></a>`).join("")}</div>`;
      }
      html += `</section>`;
    }
    return `<div class="page-head"><h1>★ ${"Learning"}</h1>
        <div class="head-actions">
          <select id="main-filter">${opts}</select>
          ${READ_ONLY || !html ? "" : `<button class="btn" id="sel-toggle">${ui.mainSelect ? "Done" : "Select…"}</button>`}
          <button class="btn" id="copy-main">Copy as text</button>
          <button class="btn" onclick="window.print()">Print</button>
        </div></div>
      ${ui.mainSelect ? `<div class="callout select-bar"><span id="sel-count">${ui.mainPicked.size} selected</span>
        <button class="btn" id="sel-all">Select all shown</button>
        <button class="btn danger" id="sel-remove" ${ui.mainPicked.size ? "" : "disabled"}>Remove from Learning (unstar)</button>
        <button class="btn" id="sel-cancel">Cancel</button></div>` : ""}
      ${html || (READ_ONLY ? '<p class="muted">Nothing in Learning yet.</p>' : `<div class="callout">Nothing in Learning yet. Open any case and click the ☆ star next to each algorithm you want to learn.</div>`)}`;
  }
 
  function mountMain() {
    $("#main-filter").addEventListener("change", (e) => { ui.mainSet = e.target.value; ui.mainPicked.clear(); render(); });
    const tog = $("#sel-toggle");
    if (tog) tog.addEventListener("click", () => { ui.mainSelect = !ui.mainSelect; ui.mainPicked.clear(); render(); });
    if (ui.mainSelect) {
      const keepScroll = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };
      for (const card of document.querySelectorAll(".main-card.selectable")) {
        card.addEventListener("click", (e) => {
          e.preventDefault();
          const id = card.dataset.case;
          ui.mainPicked.has(id) ? ui.mainPicked.delete(id) : ui.mainPicked.add(id);
          keepScroll();
        });
      }
      $("#sel-all").addEventListener("click", () => {
        document.querySelectorAll(".main-card.selectable").forEach((c) => ui.mainPicked.add(c.dataset.case));
        keepScroll();
      });
      $("#sel-cancel").addEventListener("click", () => { ui.mainSelect = false; ui.mainPicked.clear(); render(); });
      $("#sel-remove").addEventListener("click", async () => {
        const ids = [...ui.mainPicked];
        if (!ids.length) return;
        if (!confirm(`Remove ${ids.length} case(s) from Learning? Their stars will be cleared. The cases and algs stay in their sets.`)) return;
        const n = ids.length;
        await act(async () => {
          for (const id of ids) {
            const c = db.cases.find((x) => x.id === id);
            for (const a of c ? learningAlgs(c) : []) await api("PATCH", `cases/${c.id}/algs/${a.id}`, { main: false });
          }
          ui.mainPicked.clear();
          ui.mainSelect = false;
        }, `Removed ${n} from Learning`);
      });
    }
    $("#copy-main").addEventListener("click", async () => {
      const lines = [];
      for (const s of db.sets) {
        if (ui.mainSet && s.id !== ui.mainSet) continue;
        const list = casesOf(s.id).filter(mainAlg);
        if (!list.length) continue;
        lines.push(`== ${s.name} ==`);
        for (const c of list) for (const a of learningAlgs(c)) lines.push(`${c.name}: ${a.alg}`);
        lines.push("");
      }
      try { await navigator.clipboard.writeText(lines.join("\n")); toast("Copied to clipboard"); } catch (e) { toast("Could not copy", true); }
    });
  }
 
  function pageSearch(q) {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = db.cases.filter((c) => {
      const set = setById(c.set) || {};
      const hay = [c.name, c.group, c.notes, c.setup, set.name, ...c.algs.flatMap((a) => [a.alg, a.notes, ...(a.tags || [])])].join(" ").toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    return `<div class="page-head"><h1>Search: “${esc(q)}”</h1></div>
      ${hits.length ? `<div class="case-grid">${hits.map((c) => caseCard(c, { showSet: true })).join("")}</div>` : '<p class="muted">Nothing found.</p>'}`;
  }
 
  // ---------------- import ----------------
  const CSV_TEMPLATE = "set,group,case,alg,main,tags,notes,setup\n" +
    "F2L,Basic inserts,F2L 1,U R U' R',yes,,,\n" +
    "F2L,Basic inserts,F2L 1,R' F R F',,sledgehammer,,\n" +
    "OLL,Sune,Sune,R U R' U R U2 R',yes,,,\n";
 
  function pageImport() {
    const tab = ui.importTab;
    const tabs = [["file", "File (CSV / JSON)"], ["text", "Paste text"], ["url", "Web address"]]
      .map(([k, v]) => `<button class="tab ${tab === k ? "on" : ""}" data-tab="${k}">${v}</button>`).join("");
    let source = "";
    if (tab === "file") {
      source = `<p>Choose a <b>.csv</b> or <b>.json</b> file. CSV files need a header row with at least an <span class="mono">alg</span> column.
        <a href="#" id="dl-template">Download a CSV template</a>.</p>
        <p class="muted small">A JSON file exported from this app can be imported back to merge or edit algorithms systematically.</p>
        <input type="file" id="import-file" accept=".csv,.tsv,.json,.txt,text/csv,application/json">`;
    } else if (tab === "text") {
      source = `<p>Paste algorithms, one per line. Lines like <span class="mono">F2L 3: U' R U R'</span> or a case title on its own line
        followed by its algorithms are acceptable.</p>
        <textarea id="import-text" rows="10" class="mono" placeholder="F2L 1&#10;U R U' R'&#10;y U' L' U L&#10;&#10;F2L 2: y U' L' U L">${esc(ui.importText || "")}</textarea>
        <div class="actions"><button class="btn primary" id="parse-text">Preview</button></div>`;
    } else {
      source = `<p>Enter the address of a web page, CSV or JSON file. The page is downloaded by the app on your own computer.
        You need to check the algorithms before importing.</p>
        <div class="add-alg-row"><input id="import-url" type="url" placeholder="https://…" value="${esc(ui.importUrl || "")}">
        <button class="btn primary" id="fetch-url">Fetch</button></div>
        <p class="muted small">Please follow each website's terms of use.</p>`;
    }
    return `<div class="page-head"><h1>Import algorithms</h1></div>
      <div class="tabs">${tabs}</div>
      <div class="panel">${source}</div>
      <div id="preview">${ui.importRows ? previewHTML() : ""}</div>`;
  }
 
  function previewHTML() {
    const rows = ui.importRows;
    const setNames = db.sets.map((s) => s.name);
    const rowHTML = rows.map((r, i) => {
      const valid = !Cube.parse(r.alg).error;
      const ready = valid && r.set && r.case;
      return `<tr class="${valid ? "" : "invalid"}" data-i="${i}">
        <td><input type="checkbox" data-f="on" ${r.on ? "checked" : ""}></td>
        <td><input data-f="set" list="set-names" value="${esc(r.set)}" class="${r.set ? "" : "need"}"></td>
        <td><input data-f="group" value="${esc(r.group)}"></td>
        <td><input data-f="case" value="${esc(r.case)}" class="${r.case ? "" : "need"}"></td>
        <td><input data-f="alg" class="mono ${valid ? "" : "need"}" value="${esc(r.alg)}"></td>
        <td class="c"><input type="checkbox" data-f="main" ${r.main ? "checked" : ""}></td>
        <td><input data-f="tags" value="${esc(r.tags)}"></td>
        <td class="c">${ready ? "✓" : '<span class="warn-text" title="Needs a set, a case name and a valid algorithm">!</span>'}</td>
      </tr>`;
    }).join("");
    const chosen = rows.filter((r) => r.on).length;
    return `<div class="panel">
      <h2>Check before importing <span class="muted">(${rows.length} found${ui.importSource ? " in " + esc(ui.importSource) : ""})</span></h2>
      <div class="bulk">
        <span>For ticked rows, set</span>
        <input id="bulk-set" list="set-names" placeholder="Set (e.g. F2L)">
        <input id="bulk-group" placeholder="Group (optional)">
        <button class="btn" id="bulk-apply">Apply</button>
        <button class="btn" id="bulk-name" title="Give rows with no case name a numbered name">Name empty cases</button>
        <button class="btn" id="bulk-toggle">Tick / untick all</button>
      </div>
      <datalist id="set-names">${setNames.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
      <div class="table-wrap"><table class="preview">
        <thead><tr><th></th><th>Set</th><th>Group</th><th>Case</th><th>Algorithm</th><th>Learning ★</th><th>Tags</th><th></th></tr></thead>
        <tbody>${rowHTML}</tbody></table></div>
      <p class="muted small">New sets and cases are created automatically. Algorithms already in a case are skipped. Rows with the same case name are
        grouped as alternatives of one case.</p>
      <label class="check"><input type="checkbox" id="replace-main"> If a case already has starred (Learning) algs, unstar them and keep only the imported stars</label>
      <div class="actions"><button class="btn" id="cancel-import">Cancel</button>
        <button class="btn primary" id="do-import">Import ${chosen} row${chosen === 1 ? "" : "s"}</button></div>
    </div>`;
  }
 
  function setPreview(rows, source) {
    ui.importRows = rows.map((r) => ({
      set: r.set || "", group: r.group || "", case: r.case || "", alg: r.alg || "",
      main: /^(1|true|yes|y|x|main|\*)$/i.test(String(r.main || "")), tags: r.tags || "",
      notes: r.notes || "", setup: r.setup || "", view: r.view || "", on: !Cube.parse(r.alg).error || !r.alg,
    }));
    ui.importSource = source || "";
    render();
    if (!rows.length) toast("No algorithms were found", true);
    else $("#preview").scrollIntoView({ behavior: "smooth" });
  }
 
  async function preview(body) {
    try {
      const res = await api("POST", "import/preview", body);
      setPreview(res.rows, res.source);
    } catch (e) { toast(e.message, true); }
  }
 
  function mountImport() {
    $$(".tab").forEach((b) => b.addEventListener("click", () => { ui.importTab = b.dataset.tab; render(); }));
    const file = $("#import-file");
    if (file) file.addEventListener("change", async () => {
      const f = file.files[0];
      if (!f) return;
      const text = await f.text();
      const isJson = /\.json$/i.test(f.name) || /^\s*[\[{]/.test(text);
      const isCsv = /\.(csv|tsv)$/i.test(f.name);
      preview({ format: isJson ? "json" : isCsv ? "csv" : "text", text });
    });
    const tpl = $("#dl-template");
    if (tpl) tpl.addEventListener("click", (e) => {
      e.preventDefault();
      download("algorithms-template.csv", CSV_TEMPLATE, "text/csv");
    });
    const pt = $("#parse-text");
    if (pt) {
      $("#import-text").addEventListener("input", (e) => (ui.importText = e.target.value));
      pt.addEventListener("click", () => preview({ format: "text", text: $("#import-text").value }));
    }
    const fu = $("#fetch-url");
    if (fu) {
      const go = async () => {
        const url = $("#import-url").value.trim();
        if (!url) return;
        ui.importUrl = url;
        fu.disabled = true; fu.textContent = "Fetching…";
        await preview({ format: "url", url });
        const again = $("#fetch-url");
        if (again) { again.disabled = false; again.textContent = "Fetch"; }
      };
      fu.addEventListener("click", go);
      $("#import-url").addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    }
    if (!ui.importRows) return;
    $$("table.preview tbody tr").forEach((tr) => {
      const r = ui.importRows[+tr.dataset.i];
      $$("[data-f]", tr).forEach((inp) => inp.addEventListener("change", () => {
        const f = inp.dataset.f;
        r[f] = inp.type === "checkbox" ? inp.checked : inp.value;
        if (f !== "on" && f !== "main") render(); // refresh row status
        else $("#do-import").textContent = `Import ${ui.importRows.filter((x) => x.on).length} rows`;
      }));
    });
    $("#bulk-apply").addEventListener("click", () => {
      const s = $("#bulk-set").value.trim(), g = $("#bulk-group").value.trim();
      for (const r of ui.importRows) if (r.on) { if (s) r.set = s; if (g) r.group = g; }
      render();
    });
    $("#bulk-name").addEventListener("click", () => {
      const counters = {};
      for (const r of ui.importRows) {
        if (!r.on || r.case) continue;
        const prefix = r.set || "Case";
        const existing = (db.sets.find((s) => s.name === r.set) ? casesOf(db.sets.find((s) => s.name === r.set).id).length : 0);
        counters[prefix] = (counters[prefix] ?? existing) + 1;
        r.case = `${prefix} ${counters[prefix]}`;
      }
      render();
    });
    $("#bulk-toggle").addEventListener("click", () => {
      const all = ui.importRows.every((r) => r.on);
      ui.importRows.forEach((r) => (r.on = !all));
      render();
    });
    $("#cancel-import").addEventListener("click", () => { ui.importRows = null; render(); });
    $("#do-import").addEventListener("click", async () => {
      const rows = ui.importRows.filter((r) => r.on).map((r) => ({ ...r, main: r.main ? "yes" : "" }));
      if (!rows.length) return toast("Tick at least one row", true);
      const bad = rows.filter((r) => !r.set || !r.case || Cube.parse(r.alg).error);
      if (bad.length) return toast(`${bad.length} ticked row(s) need a set, a case name and a valid algorithm`, true);
      const sum = await act(() => api("POST", "import/commit", { rows, replace_main: $("#replace-main").checked }));
      ui.importRows = null;
      render();
      modal("Import finished", `<ul class="summary">
          <li><b>${sum.algs_added}</b> algorithm(s) added</li>
          <li><b>${sum.cases_created}</b> new case(s), <b>${sum.sets_created}</b> new set(s)</li>
          <li><b>${sum.algs_skipped}</b> skipped (already there)</li>
          ${sum.errors.length ? `<li class="warn-text">${sum.errors.map(esc).join("<br>")}</li>` : ""}
        </ul><div class="actions"><button class="btn primary" data-close>OK</button></div>`);
    });
  }
 
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
 
  const EXPORT_FIELDS = ["set", "group", "case", "alg", "main", "tags", "notes", "setup", "view"];
 
  /** Same CSV as the local app's export (so it can be imported into the app). */
  function exportCSV(data) {
    const names = Object.fromEntries(data.sets.map((s) => [s.id, s.name]));
    const cell = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = [EXPORT_FIELDS.join(",")];
    for (const c of data.cases) {
      const base = { set: names[c.set] || c.set, group: c.group || "", case: c.name, setup: c.setup || "", view: c.view || "" };
      const algs = c.algs.length ? c.algs : [{ alg: "" }];
      for (const a of algs) {
        const row = { ...base, alg: a.alg || "", main: a.main ? "yes" : "", tags: (a.tags || []).join(", "), notes: a.notes || "" };
        lines.push(EXPORT_FIELDS.map((f) => cell(String(row[f] ?? ""))).join(","));
      }
    }
    return "\ufeff" + lines.join("\r\n") + "\r\n";
  }
 
  function pageExport() {
    const algs = db.cases.reduce((t, c) => t + c.algs.length, 0);
    const exportPanel = `<div class="panel">
        <p>${READ_ONLY ? "This collection has" : "You have"} <b>${db.cases.length}</b> cases and <b>${algs}</b> algorithms.</p>
        <div class="actions left-align">
          ${READ_ONLY
            ? `<button class="btn primary" id="dl-json">Download JSON</button>
               <button class="btn" id="dl-csv">Download CSV (for Excel / Numbers / Google Sheets)</button>`
            : `<a class="btn primary" href="/api/export.json" download>Download JSON (full backup)</a>
               <a class="btn" href="/api/export.csv" download>Download CSV (for Excel / Numbers / Google Sheets)</a>`}
        </div>
        <p class="muted small">JSON keeps everything (sets, groups, Learning stars, notes, diagram settings)${READ_ONLY
          ? ". Both files can be imported into your own copy of the Cubing Algorithm Manager (free, runs on your computer)."
          : " and can be imported back into this app. CSV is handy for editing in a spreadsheet and importing again."}</p>
      </div>`;
    if (READ_ONLY) {
      return `<div class="page-head"><h1>Export</h1></div>${exportPanel}`;
    }
    return `<div class="page-head"><h1>Export, publish &amp; backups</h1></div>
      ${exportPanel}
      <div class="panel">
        <h2>Publish to your website</h2>
        <p>Copies your current algorithms into <span class="mono">published/algorithms.json</span> in the app folder. That is the file
          your read-only website shows. After publishing, upload the change to GitHub (in GitHub Desktop: <b>Commit to main</b>, then
          <b>Push origin</b>); the website updates within a minute or two.</p>
        <div class="actions left-align"><button class="btn primary" id="publish">Publish my algorithms</button></div>
        <p class="muted small" id="publish-status">${info.published_at ? `Last published: ${esc(info.published_at.replace("T", " "))}` : "Not published yet."}</p>
      </div>
      <div class="panel">
        <h2>Where your data lives</h2>
        <p>Your algorithms are saved in this file on your Mac:</p>
        <p class="mono path">${esc(info.data_path || "")}</p>
        <p>Every change also keeps a copy of the previous version in:</p>
        <p class="mono path">${esc(info.backup_dir || "")}</p>
        <p class="muted small">(The last ${esc(info.max_backups || 3)} versions are kept. To restore one, stop the app, copy it over the main file, and start the app again.)</p>
      </div>`;
  }
 
  function mountExport() {
    const stamp = new Date().toISOString().slice(0, 10);
    const j = $("#dl-json"), c = $("#dl-csv"), pub = $("#publish");
    if (j) j.addEventListener("click", () => download(`algorithms-${stamp}.json`, JSON.stringify(db, null, 2), "application/json"));
    if (c) c.addEventListener("click", () => download(`algorithms-${stamp}.csv`, exportCSV(db), "text/csv"));
    if (pub) pub.addEventListener("click", async () => {
      try {
        const res = await api("POST", "publish", {});
        info.published_at = res.published_at;
        $("#publish-status").textContent = `Published ${res.cases} cases to ${res.path}. Now commit and push it to GitHub.`;
        toast("Published");
      } catch (e) { toast(e.message, true); }
    });
  }
 
  // ---------------- router ----------------
  function currentRoute() { return decodeURIComponent(location.hash.replace(/^#/, "")) || "/"; }
 
  function render() {
    const route = currentRoute();
    renderSidebar(route);
    const main = $("#main");
    const m = route.match(/^\/(set|case|search)\/(.+)$/);
    // Same page (after an edit): stay where you were. Returning to a page you visited
    // before (e.g. back to the set after editing a case): go back to where you left it.
    const scroll = main.dataset.route === route ? window.scrollY : (scrollMemory[route] || 0);
    if (m && m[1] === "set") { main.innerHTML = pageSet(m[2]); mountSet(m[2]); }
    else if (m && m[1] === "case") { main.innerHTML = pageCase(m[2]); mountCase(m[2]); }
    else if (m && m[1] === "search") { main.innerHTML = pageSearch(m[2]); }
    else if (route === "/main") { main.innerHTML = pageMain(); mountMain(); }
    else if (route === "/import" && !READ_ONLY) { main.innerHTML = pageImport(); mountImport(); }
    else if (route === "/export") { main.innerHTML = pageExport(); mountExport(); }
    else { main.innerHTML = pageHome(); }
    main.dataset.route = route;
    window.scrollTo(0, scroll);
    // Coming back to a set from a case: make sure that case's card is on screen.
    if (lastCase && route.startsWith("/set/")) {
      const card = $(`.case-card[href="#/case/${lastCase}"]`);
      if (card) {
        const r = card.getBoundingClientRect();
        if (r.bottom < 60 || r.top > window.innerHeight) card.scrollIntoView({ block: "center" });
        card.classList.add("just-visited");
      }
    }
    const caseMatch = route.match(/^\/case\/(.+)$/);
    lastCase = caseMatch ? caseMatch[1] : lastCase;
  }
 
  const scrollMemory = {};
  let lastCase = null;
  window.addEventListener("hashchange", () => {
    const prev = $("#main").dataset.route;
    if (prev) scrollMemory[prev] = window.scrollY;
    $("#modal-root").innerHTML = "";
    ui.tempView = {};
    render();
  });
  let searchTimer;
  $("#search").addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const q = e.target.value.trim();
      if (q) location.hash = "#/search/" + encodeURIComponent(q);
      else if (location.hash.startsWith("#/search/")) location.hash = "#/";
    }, 200);
  });
 
  (async function start() {
    try {
      [db, info] = await Promise.all([api("GET", "db"), api("GET", "info")]);
      render();
    } catch (e) {
      $("#main").innerHTML = `<div class="callout error">Could not reach the app server. Is it still running? (${esc(e.message)})</div>`;
    }
  })();
})();
 