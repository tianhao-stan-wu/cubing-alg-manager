/*
 * Cube engine and 2D case diagrams.
 *
 * The cube is a list of 54 stickers. Each sticker has a position (the cubie it
 * sits on, x/y/z in -1..1) and a normal (which way it faces). Moves rotate the
 * stickers of a layer. x = right, y = up, z = towards the viewer (front).
 *
 * Works in the browser (window.Cube) and in Node (module.exports) for tests.
 */
(function (root) {
  "use strict";
 
  // Colours of each face when the cube is solved. Change these to match your cube.
  // Default: yellow top, white bottom, green front (white cross on the bottom).
  const COLORS = {
    U: "#ffd500", // yellow
    D: "#ffffff", // white
    F: "#009b48", // green
    B: "#0046ad", // blue
    R: "#ff5800", // orange
    L: "#b71234", // red
  };
  const GREY = "#55575c";
  const OUTLINE = "#1b1c1f";
 
  const FACE_NORMALS = {
    U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], R: [1, 0, 0], L: [-1, 0, 0],
  };
 
  // letter -> [axis, direction of a clockwise quarter turn, which layers move]
  const ALL = () => true;
  const MOVES = {
    R: ["x", -1, (p) => p[0] === 1], L: ["x", 1, (p) => p[0] === -1], M: ["x", 1, (p) => p[0] === 0],
    r: ["x", -1, (p) => p[0] >= 0], l: ["x", 1, (p) => p[0] <= 0], x: ["x", -1, ALL],
    U: ["y", -1, (p) => p[1] === 1], D: ["y", 1, (p) => p[1] === -1], E: ["y", 1, (p) => p[1] === 0],
    u: ["y", -1, (p) => p[1] >= 0], d: ["y", 1, (p) => p[1] <= 0], y: ["y", -1, ALL],
    F: ["z", -1, (p) => p[2] === 1], B: ["z", 1, (p) => p[2] === -1], S: ["z", -1, (p) => p[2] === 0],
    f: ["z", -1, (p) => p[2] >= 0], b: ["z", 1, (p) => p[2] <= 0], z: ["z", -1, ALL],
  };
 
  // Rotate a vector a quarter turn about an axis (dir +1 = counter-clockwise, right-hand rule).
  function rot(v, axis, dir) {
    const [x, y, z] = v;
    if (axis === "x") return dir > 0 ? [x, -z, y] : [x, z, -y];
    if (axis === "y") return dir > 0 ? [z, y, -x] : [-z, y, x];
    return dir > 0 ? [-y, x, z] : [y, -x, z];
  }
 
  // ---------------- notation ----------------
  const MOVE_RE = /([RLUDFB]w|[RLUDFBrludfbMESxyz])(\d*)(['’`]?)(\d*)/y;
  const IGNORED_RE = /[\s()\[\]{},.*]+/g;
  const REPEAT_RE = /\(([^()]*)\)\s*([2-9])(?![\d'’`])/;
 
  /** Expand repeated groups: "(R U R' U')2" -> "R U R' U' R U R' U'". */
  function expandRepeats(text) {
    let prev;
    do {
      prev = text;
      text = text.replace(REPEAT_RE, (m, body, n) => " " + Array(+n).fill(body).join(" ") + " ");
    } while (text !== prev);
    return text;
  }
 
  /** Parse an algorithm. Returns {moves:[{letter, turns}], error}. turns: 1, 2 or -1. */
  function parse(alg) {
    const text = expandRepeats(String(alg || "")).replace(IGNORED_RE, " ").trim();
    const moves = [];
    let pos = 0;
    while (pos < text.length) {
      if (text[pos] === " ") { pos++; continue; }
      MOVE_RE.lastIndex = pos;
      const m = MOVE_RE.exec(text);
      if (!m || m[0].length === 0) {
        return { moves, error: `Unknown move at "${text.slice(pos, pos + 6)}"` };
      }
      let [, letter, n1, prime, n2] = m;
      if (n1 && n2) return { moves, error: `Bad move "${m[0]}"` };
      const n = parseInt(n1 || n2 || "1", 10);
      if (![1, 2, 3].includes(n)) return { moves, error: `Bad amount in "${m[0]}"` };
      if (letter.length === 2) letter = letter[0].toLowerCase(); // Rw -> r
      let turns = n === 2 ? 2 : n === 3 ? -1 : 1;
      if (prime) turns = turns === 2 ? 2 : -turns;
      moves.push({ letter, turns });
      pos = MOVE_RE.lastIndex;
    }
    return { moves, error: moves.length ? null : "No moves" };
  }
 
  function invert(moves) {
    return moves.slice().reverse().map((m) => ({ letter: m.letter, turns: m.turns === 2 ? 2 : -m.turns }));
  }
 
  function moveCount(alg) {
    // Half-turn metric, ignoring rotations.
    const p = parse(alg);
    return p.error ? null : p.moves.filter((m) => !"xyz".includes(m.letter)).length;
  }
 
  // ---------------- cube state ----------------
  function solved() {
    const stickers = [];
    for (const [face, n] of Object.entries(FACE_NORMALS)) {
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          const p = n.map((c, i) => (c !== 0 ? c : null));
          // fill the two free coordinates with a, b
          const free = [0, 1, 2].filter((i) => n[i] === 0);
          p[free[0]] = a; p[free[1]] = b;
          stickers.push({ p, n: n.slice(), c: face });
        }
      }
    }
    return stickers;
  }
 
  function applyMoves(state, moves) {
    for (const mv of moves) {
      const [axis, dir, inLayer] = MOVES[mv.letter];
      const q = mv.turns === 2 ? 2 : 1;
      const d = mv.turns === -1 ? -dir : dir;
      for (const s of state) {
        if (!inLayer(s.p)) continue;
        for (let i = 0; i < q; i++) { s.p = rot(s.p, axis, d); s.n = rot(s.n, axis, d); }
      }
    }
    return state;
  }
 
  function apply(state, alg) {
    const p = typeof alg === "string" ? parse(alg) : { moves: alg, error: null };
    if (p.error) throw new Error(p.error);
    return applyMoves(state, p.moves);
  }
 
  const key = (p, n) => p.join(",") + "|" + n.join(",");
  function index(state) {
    const m = new Map();
    for (const s of state) m.set(key(s.p, s.n), s.c);
    return m;
  }
  function colorAt(idx, p, n) { return idx.get(key(p, n)); }
 
  function centerColor(idx, face) {
    const n = FACE_NORMALS[face];
    return colorAt(idx, n, n);
  }
 
  const clone = (state) => state.map((s) => ({ p: s.p.slice(), n: s.n.slice(), c: s.c }));
 
  /**
   * Turn the whole cube back to the standard orientation (top colour on top, front colour in
   * front). Needed because algorithms may contain rotations, e.g. "x' R U' R D2 ..." or "y U' L' U L":
   * the case is always shown, and checked, as you hold the cube before starting.
   */
  const ROTATIONS = (() => {
    const list = [];
    for (const a of ["", "x", "x2", "x'", "z", "z'"]) for (const b of ["", "y", "y2", "y'"]) list.push(parse((a + " " + b).trim() || "y y y y").moves);
    return list;
  })();
  /** The whole-cube rotation that brings `state` back to the standard orientation. */
  function findFix(state) {
    const ok = (st) => { const i = index(st); return centerColor(i, "U") === "U" && centerColor(i, "F") === "F"; };
    if (ok(state)) return [];
    for (const r of ROTATIONS) if (ok(applyMoves(clone(state), r))) return r;
    return [];
  }
  function orientUp(state) {
    const fix = findFix(state);
    return fix.length ? applyMoves(state, fix) : state;
  }
 
  /** The case state: what the cube looks like before you do the algorithm. */
  function caseState({ setup, alg }) {
    const st = solved();
    if (setup && setup.trim()) return orientUp(apply(st, setup));
    const p = parse(alg);
    if (p.error) return null;
    // If the algorithm ends with the cube turned (net rotation), start from a solved cube turned
    // the same way, so the case comes out in the standard orientation.
    const fix = findFix(applyMoves(solved(), p.moves));
    return applyMoves(st, invert(fix).concat(invert(p.moves)));
  }
 
  // ---------------- solved checks (used to verify that alternatives solve a case) ----------------
  function facesUniform(state, filter) {
    const idx = index(state);
    for (const s of state) {
      if (filter && !filter(s)) continue;
      const face = Object.keys(FACE_NORMALS).find((f) => FACE_NORMALS[f].every((v, i) => v === s.n[i]));
      if (s.c !== centerColor(idx, face)) return false;
    }
    return true;
  }
 
  /** Is the first two layers solved (relative to the centres), whichever face is on top? */
  function f2lSolved(state) {
    const idx = index(state);
    const top = centerColor(idx, "U");
    // stickers of pieces that are not last-layer pieces must match their centre
    const llPieces = new Set();
    for (const s of state) if (s.c === top) llPieces.add(s.p.join(","));
    return facesUniform(state, (s) => !llPieces.has(s.p.join(",")) || s.p.every((v, i) => v === s.n[i]));
  }
 
  function ollSolved(state) {
    if (!f2lSolved(state)) return false;
    const idx = index(state);
    const top = centerColor(idx, "U");
    return state.filter((s) => s.n[1] === 1).every((s) => s.c === top);
  }
 
  function fullySolved(state) { return facesUniform(state); }
 
  const AUFS = [[], [{ letter: "U", turns: 1 }], [{ letter: "U", turns: 2 }], [{ letter: "U", turns: -1 }]];
 
  /**
   * Does `alg` solve the case (given by setup or by reference alg)? Allows a U
   * turn before and after. kind: "f2l", "oll" or "ll".
   */
  function solvesCase(kind, caseInfo, alg) {
    const start = caseState(caseInfo);
    const p = parse(alg);
    if (!start || p.error) return null;
    const check = kind === "f2l" ? f2lSolved : kind === "oll" ? ollSolved : fullySolved;
    // For last-layer cases, also allow looking at the cube from another side (y rotations),
    // because algorithms may start or end with a rotation. F2L keeps the slot fixed.
    const views = kind === "f2l" ? [[]] : AUFS.map((a) => a.map((m) => ({ letter: "y", turns: m.turns })));
    for (const view of views) for (const auf of AUFS) {
      const pre = view.concat(auf);
      for (const post of AUFS) {
        let st = applyMoves(clone(start), pre.concat(p.moves));
        st = applyMoves(orientUp(st), post);
        if (check(st)) return true;
      }
    }
    return false;
  }
 
  // ---------------- diagrams ----------------
  // Rotation that turns the FR slot to each position in the picture.
  const VIEW_ROTATION = { FR: "", FL: "y", BL: "y2", BR: "y'" };
 
  function colorFn(state, kind) {
    const idx = index(state);
    const top = centerColor(idx, "U");
    const llPieces = new Set();
    for (const s of state) if (s.c === top) llPieces.add(s.p.join(","));
    return (p, n) => {
      const c = colorAt(idx, p, n);
      if (!c) return GREY;
      if (kind === "oll") return c === top ? COLORS[c] : GREY;
      if (kind === "f2l") {
        const isCenter = p.filter((v) => v !== 0).length === 1;
        if (!isCenter && llPieces.has(p.join(","))) return GREY;
      }
      return COLORS[c];
    };
  }
 
  function poly(points, fill, extra = "") {
    const d = points.map((pt) => pt.map((v) => v.toFixed(2)).join(",")).join(" ");
    return `<polygon points="${d}" fill="${fill}" stroke="${OUTLINE}" stroke-width="1.2" stroke-linejoin="round"${extra}/>`;
  }
 
  /** Top-down last-layer view: U face with the side stickers of the top layer around it. */
  function llSVG(state, kind, size) {
    const color = colorFn(state, kind);
    const cell = 30, side = 11, gap = 3, pad = 2;
    const off = pad + side + gap;
    const total = off * 2 + cell * 3;
    const parts = [];
    const sq = (x, y, w, h, fill) =>
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="${OUTLINE}" stroke-width="1.5"/>`;
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        parts.push(sq(off + (x + 1) * cell, off + (z + 1) * cell, cell, cell, color([x, 1, z], [0, 1, 0])));
      }
    }
    const inset = 2;
    for (let i = -1; i <= 1; i++) {
      const a = off + (i + 1) * cell + inset, len = cell - inset * 2;
      parts.push(sq(a, pad, len, side, color([i, 1, -1], [0, 0, -1])));          // back
      parts.push(sq(a, off + cell * 3 + gap, len, side, color([i, 1, 1], [0, 0, 1]))); // front
      parts.push(sq(pad, a, side, len, color([-1, 1, i], [-1, 0, 0])));         // left
      parts.push(sq(off + cell * 3 + gap, a, side, len, color([1, 1, i], [1, 0, 0]))); // right
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" class="cube-diagram">${parts.join("")}</svg>`;
  }
 
  /** 3D-looking view of the U, F and R faces (for F2L cases). */
  function isoSVG(state, kind, size) {
    const color = colorFn(state, kind);
    const C = Math.cos(Math.PI / 6), S = 0.5, scale = 22;
    const proj = ([x, y, z]) => [(x - z) * C * scale, ((x + z) * S - y) * scale];
    const faces = [
      { n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, 1] },
      { n: [0, 0, 1], a: [1, 0, 0], b: [0, 1, 0] },
      { n: [1, 0, 0], a: [0, 0, -1], b: [0, 1, 0] },
    ];
    const parts = [];
    const h = 0.46;
    for (const f of faces) {
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const p = [0, 1, 2].map((k) => f.n[k] + f.a[k] * i + f.b[k] * j);
          const c = [0, 1, 2].map((k) => p[k] + f.n[k] * 0.5);
          const corner = (sa, sb) => proj([0, 1, 2].map((k) => c[k] + f.a[k] * sa * h + f.b[k] * sb * h));
          parts.push(poly([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], color(p, f.n)));
        }
      }
    }
    const w = 3 * C * scale * 2 / 2 + 4; // half width
    const vb = `${(-w).toFixed(1)} ${(-3.1 * scale).toFixed(1)} ${(2 * w).toFixed(1)} ${(6.2 * scale).toFixed(1)}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${size}" height="${size}" class="cube-diagram">${parts.join("")}</svg>`;
  }
 
  // The four F2L slots: corner position, edge position, and the rotation that brings the slot to FR.
  const SLOTS = [
    { name: "FR", corner: [1, -1, 1], edge: [1, 0, 1], toFR: "" },
    { name: "FL", corner: [-1, -1, 1], edge: [-1, 0, 1], toFR: "y'" },
    { name: "BL", corner: [-1, -1, -1], edge: [-1, 0, -1], toFR: "y2" },
    { name: "BR", corner: [1, -1, -1], edge: [1, 0, -1], toFR: "y" },
  ];
 
  /** Slots whose corner or edge is not solved. */
  function unsolvedSlots(state) {
    const idx = index(state);
    const bad = [];
    for (const slot of SLOTS) {
      for (const p of [slot.corner, slot.edge]) {
        const wrong = [0, 1, 2].some((k) => {
          if (p[k] === 0) return false;
          const n = [0, 0, 0]; n[k] = p[k];
          return colorAt(idx, p, n) !== colorAt(idx, n, n);
        });
        if (wrong) { bad.push(slot); break; }
      }
    }
    return bad;
  }
 
  /**
   * If exactly one slot other than FR is unsolved, swap the side colours so that slot's
   * pieces are shown in the front-right colours (the pieces themselves do not move).
   */
  function recolorToFR(state) {
    const bad = unsolvedSlots(state);
    if (bad.length !== 1 || !bad[0].toFR) return SLOTS[0];
    const turned = apply(solved(), bad[0].toFR);
    const idx = index(turned);
    const map = {};
    // After the rotation, face f's centre holds colour c: colour c belongs where f is.
    for (const [f, n] of Object.entries(FACE_NORMALS)) map[colorAt(idx, n, n)] = f;
    for (const st of state) st.c = map[st.c];
    return bad[0];
  }
 
  /** The F2L slot ("FR", "FL", "BL" or "BR") that a case's algorithm solves. */
  function caseSlot(info) {
    let state;
    try { state = caseState(info || {}); } catch (e) { state = null; }
    if (!state) return "FR";
    const bad = unsolvedSlots(state);
    return bad.length === 1 ? bad[0].name : "FR";
  }
 
  function placeholderSVG(size, text) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" class="cube-diagram"><rect x="8" y="8" width="84" height="84" rx="8" fill="#2a2c31" stroke="#44474e" stroke-dasharray="4 4"/><text x="50" y="57" text-anchor="middle" font-size="22" fill="#8a8f98" font-family="sans-serif">${text}</text></svg>`;
  }
 
  /**
   * Draw a case. info: {setup, alg, view}; kind: "f2l" | "oll" | "ll".
   */
  function diagram(kind, info, size = 120) {
    let state;
    try { state = caseState(info || {}); } catch (e) { state = null; }
    if (!state) return placeholderSVG(size, "?");
    if (kind === "f2l") {
      // Cases for another slot (e.g. a Four-Sided F2L alg for BL) are drawn like the
      // usual front-right case: the pair is shown in green/orange, in the slot it goes to.
      const slot = recolorToFR(state);
      // Turn the whole cube so the case's slot moves to the chosen position
      // (e.g. FL: orange face in front, the pair at the front-left slot).
      // With no choice, the slot stays where the algorithm solves it.
      const view = (info && info.view) || slot.name;
      const turn = [slot.toFR, VIEW_ROTATION[view]].filter(Boolean).join(" ");
      if (turn) apply(state, turn);
      return isoSVG(state, kind, size);
    }
    return llSVG(state, kind, size);
  }
 
  const api = {
    COLORS, parse, invert, moveCount, solved, apply, applyMoves, caseState,
    f2lSolved, ollSolved, fullySolved, solvesCase, orientUp, caseSlot, diagram, placeholderSVG, index, colorAt,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Cube = api;
})(typeof window !== "undefined" ? window : globalThis);
 