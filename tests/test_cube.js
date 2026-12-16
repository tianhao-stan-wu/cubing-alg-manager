// Run with: node tests/test_cube.js
const assert = require("assert");
const path = require("path");
const Cube = require(path.join(__dirname, "..", "static", "cube.js"));

let passed = 0;
function t(name, fn) { fn(); passed++; console.log("ok -", name); }
const solvedAfter = (alg) => Cube.fullySolved(Cube.apply(Cube.solved(), alg));

t("parse handles brackets, primes, wide moves and no spaces", () => {
  const p = Cube.parse("(R U R' U')[Rw2 r'] x y2 M2'RUR'");
  assert.strictEqual(p.error, null);
  assert.deepStrictEqual(p.moves.map(m => m.letter + m.turns).join(" "), "R1 U1 R-1 U-1 r2 r-1 x1 y2 M2 R1 U1 R-1");
});
t("parse rejects junk", () => { assert.ok(Cube.parse("R U Q").error); assert.ok(Cube.parse("").error); });
t("sexy move x6 is identity", () => assert.ok(solvedAfter("R U R' U' ".repeat(6))));
t("each move x4 is identity", () => {
  for (const m of "R L U D F B M E S r l u d f b x y z Rw Uw".split(" ")) assert.ok(solvedAfter(`${m} ${m} ${m} ${m}`), m);
});
t("single move is not solved", () => assert.ok(!solvedAfter("R")));
t("alg then inverse is identity", () => {
  const alg = "r U R' U' r' F R F' M2 U2 x y' S E";
  const moves = Cube.parse(alg).moves;
  const st = Cube.applyMoves(Cube.solved(), moves);
  Cube.applyMoves(st, Cube.invert(moves));
  assert.ok(Cube.fullySolved(st));
});
t("T-perm twice is identity, once is not", () => {
  const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
  assert.ok(!solvedAfter(T));
  assert.ok(solvedAfter(T + " " + T));
});
t("Ua and Ub perms: U-perm three times is identity", () => {
  const Ua = "R U' R U R U R U' R' U' R2";
  assert.ok(solvedAfter(`${Ua} ${Ua} ${Ua}`));
});
t("Sune keeps F2L solved and solves its OLL case", () => {
  const sune = "R U R' U R U2 R'";
  const st = Cube.apply(Cube.solved(), sune);
  assert.ok(Cube.f2lSolved(st));
  assert.ok(!Cube.ollSolved(st));
  assert.ok(Cube.solvesCase("oll", { alg: sune }, sune));
  assert.ok(Cube.solvesCase("oll", { alg: sune }, "L' U2 L U L' U L"));
  assert.ok(!Cube.solvesCase("oll", { alg: sune }, "R U2 R' U' R U' R'")); // anti-sune is a different case
});
t("F2L: alternative alg for the same pair is recognised", () => {
  const ref = "U R U' R'";
  assert.ok(Cube.solvesCase("f2l", { alg: ref }, "U R U' R'"));
  assert.ok(!Cube.solvesCase("f2l", { alg: ref }, "R U R'"));
  assert.ok(Cube.solvesCase("f2l", { alg: ref }, "y U L U' L'") === false); // other slot
  assert.ok(Cube.solvesCase("f2l", { setup: "R U R'" }, "R U' R'"));
});
t("PLL check uses full colours", () => {
  const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
  const J = "R U R' F' R U R' U' R' F R2 U' R'";
  assert.ok(Cube.solvesCase("ll", { alg: T }, T));
  assert.ok(!Cube.solvesCase("ll", { alg: T }, J));
});
t("diagrams render as SVG", () => {
  for (const kind of ["f2l", "oll", "ll"]) {
    const svg = Cube.diagram(kind, { alg: "R U R' U'", view: "BL" }, 100);
    assert.ok(svg.startsWith("<svg") && svg.includes("polygon") || svg.includes("rect"));
  }
  assert.ok(Cube.diagram("ll", { alg: "garbage!" }).includes(">?<"));
});
console.log(`\n${passed} cube tests passed`);
// repeated groups
{
  const a = Cube.parse("F (R U R' U')2 F'"), b = Cube.parse("F R U R' U' R U R' U' F'");
  assert.deepStrictEqual(a.moves, b.moves);
  assert.ok(Cube.parse("(R U R' U') 2").moves.length === 8);
  assert.ok(Cube.parse("(R)3").moves.length === 3);
  console.log("ok - repeated groups expand");
}
