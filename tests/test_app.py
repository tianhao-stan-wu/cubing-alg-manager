"""Tests for the server side. Run with:  python3 -m unittest discover tests"""
 
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.request
from http.server import ThreadingHTTPServer
 
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
 
from algmanager import importers, notation  # noqa: E402
from algmanager.server import make_handler  # noqa: E402
from algmanager.store import Store, StoreError  # noqa: E402
 
 
class NotationTests(unittest.TestCase):
    def test_tokenize(self):
        self.assertEqual(notation.tokenize("(R U R' U')"), ["R", "U", "R'", "U'"])
        self.assertEqual(notation.tokenize("RUR'U'"), ["R", "U", "R'", "U'"])
        self.assertEqual(notation.tokenize("Rw2' M2 x y'"), ["Rw2'", "M2", "x", "y'"])
        self.assertEqual(notation.tokenize("R’ U2"), ["R'", "U2"])
        self.assertIsNone(notation.tokenize("R U Q"))
        self.assertIsNone(notation.tokenize("Hello"))
 
    def test_repeat_groups(self):
        self.assertEqual(notation.tokenize("F (R U R' U')2 F'"), "F R U R' U' R U R' U' F'".split())
        self.assertEqual(notation.normalize("(R U R' U') 2"), "R U R' U' R U R' U'")
 
    def test_normalize(self):
        self.assertEqual(notation.normalize("(R U R')  U'"), "R U R' U'")
 
    def test_looks_like_alg(self):
        self.assertTrue(notation.looks_like_alg("R U R' U'"))
        self.assertTrue(notation.looks_like_alg("y U' L' U L"))
        self.assertFalse(notation.looks_like_alg("F2L 1"))
        self.assertFalse(notation.looks_like_alg("Login"))
        self.assertFalse(notation.looks_like_alg("RUBBED"))
        self.assertFalse(notation.looks_like_alg("U2"))
 
 
class StoreTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.store = Store(os.path.join(self.dir.name, "data", "algorithms.json"))
 
    def tearDown(self):
        self.dir.cleanup()
 
    def test_defaults(self):
        names = [s["name"] for s in self.store.db["sets"]]
        self.assertEqual(names, ["F2L", "Advanced F2L", "Four-Sided F2L", "OLL", "PLL", "ZBLL"])
        self.assertEqual(self.store.db["cases"], [])
 
    def test_case_and_algs(self):
        c = self.store.add_case({"set": "F2L", "name": "F2L 1", "group": "Basic", "algs": [{"alg": "U R U' R'", "main": True}]})
        self.assertEqual(c["algs"][0]["main"], True)
        a2 = self.store.add_alg(c["id"], {"alg": "y U' L' U L", "tags": "back, lefty"})
        self.assertEqual(a2["tags"], ["back", "lefty"])
        with self.assertRaises(StoreError):
            self.store.add_alg(c["id"], {"alg": "(U R U' R')"})  # duplicate
        with self.assertRaises(StoreError):
            self.store.add_alg(c["id"], {"alg": "not an alg"})
        self.store.update_alg(c["id"], a2["id"], {"main": True})
        mains = [a["alg"] for a in self.store.get_case(c["id"])["algs"] if a["main"]]
        self.assertEqual(mains, ["U R U' R'", "y U' L' U L"])  # several starred (Learning) algs per case
        self.store.update_alg(c["id"], a2["id"], {"move": -1})
        self.assertEqual(self.store.get_case(c["id"])["algs"][0]["id"], a2["id"])
        self.store.delete_alg(c["id"], a2["id"])
        self.assertEqual(len(self.store.get_case(c["id"])["algs"]), 1)
        # saved to disk
        with open(self.store.path) as f:
            self.assertEqual(json.load(f)["cases"][0]["name"], "F2L 1")
        self.assertTrue(os.listdir(self.store.backup_dir))
 
    def test_duplicate_case_name(self):
        self.store.add_case({"set": "oll", "name": "OLL 1"})
        with self.assertRaises(StoreError):
            self.store.add_case({"set": "OLL", "name": "oll 1"})
 
    def test_four_sided_names_per_group(self):
        self.store.add_case({"set": "4sf2l", "group": "F2L 15", "name": "BR"})
        self.store.add_case({"set": "4sf2l", "group": "F2L 24", "name": "BR"})  # allowed: other group
        with self.assertRaises(StoreError):
            self.store.add_case({"set": "4sf2l", "group": "F2L 15", "name": "br"})
        self.store.add_case({"set": "f2l", "group": "A", "name": "X"})
        with self.assertRaises(StoreError):  # other sets still need unique names
            self.store.add_case({"set": "f2l", "group": "B", "name": "X"})
        summary = self.store.import_rows([
            {"set": "Four-Sided F2L", "group": "F2L 15", "case": "BR", "alg": "U R U' R'"},
            {"set": "Four-Sided F2L", "group": "F2L 24", "case": "BR", "alg": "R U R'"},
        ])
        self.assertEqual(summary["cases_created"], 0)
        self.assertEqual([len(self.store.find_case("4sf2l", "BR", g)["algs"]) for g in ("F2L 15", "F2L 24")], [1, 1])
 
    def test_sets(self):
        s = self.store.add_set("COLL")
        self.assertEqual(s["diagram"], "ll")
        self.store.add_case({"set": s["id"], "name": "H 1"})
        self.store.delete_set(s["id"])
        self.assertFalse(any(c["set"] == s["id"] for c in self.store.db["cases"]))
 
    def test_import_merge(self):
        rows = [
            {"set": "F2L", "group": "Basic", "case": "F2L 1", "alg": "U R U' R'", "main": "yes"},
            {"set": "F2L", "group": "Basic", "case": "F2L 1", "alg": "y U' L' U L"},
            {"set": "F2L", "case": "F2L 1", "alg": "U R U' R'"},  # duplicate
            {"set": "Winter Variation", "case": "WV 1", "alg": "R U R'"},  # new set
            {"set": "F2L", "case": "", "alg": "R U R'"},  # error
        ]
        summary = self.store.import_rows(rows)
        self.assertEqual(summary["algs_added"], 3)
        self.assertEqual(summary["algs_skipped"], 1)
        self.assertEqual(summary["cases_created"], 2)
        self.assertEqual(summary["sets_created"], 1)
        self.assertEqual(len(summary["errors"]), 1)
        case = self.store.find_case("f2l", "F2L 1")
        self.assertEqual(case["group"], "Basic")
        self.assertEqual([a["main"] for a in case["algs"]], [True, False])
        # importing another starred alg adds it to Learning next to the existing one
        self.store.import_rows([{"set": "F2L", "case": "F2L 1", "alg": "R' F R F' R U' R'", "main": "1"}])
        self.assertTrue(case["algs"][0]["main"])
        self.assertTrue(case["algs"][-1]["main"])
        self.store.import_rows([{"set": "F2L", "case": "F2L 1", "alg": "R' F R F' R U' R'", "main": "1"}], replace_main=True)
        # replace: old stars cleared, only the imported one starred
        self.assertEqual([a["main"] for a in case["algs"]], [False, False, True])
 
    def test_roundtrip_export_import(self):
        self.store.import_rows([
            {"set": "PLL", "group": "Adjacent", "case": "T Perm", "alg": "R U R' U' R' F R2 U' R' U' R U R' F'", "main": "yes", "tags": "favourite"},
            {"set": "PLL", "group": "Adjacent", "case": "T Perm", "alg": "R2 U R2 U' R2 U' D R2 U' R2 U R2 D'"},
        ])
        exported = json.dumps(self.store.snapshot())
        rows, _ = importers.parse_json(exported)
        other = Store(os.path.join(self.dir.name, "other.json"))
        other.import_rows(rows)
        case = other.find_case("pll", "T Perm")
        self.assertEqual(len(case["algs"]), 2)
        self.assertTrue(case["algs"][0]["main"])
        self.assertEqual(case["algs"][0]["tags"], ["favourite"])
        csv_text = importers.export_csv(self.store.snapshot())
        rows2 = importers.parse_csv(csv_text)
        self.assertEqual([r["alg"] for r in rows2], [r["alg"] for r in rows])
 
 
class ImporterTests(unittest.TestCase):
    def test_csv_with_header(self):
        rows = importers.parse_csv("Set,Subgroup,Case,Algorithm,Main\nF2L,Basic,F2L 1,U R U' R',yes\n")
        self.assertEqual(rows[0]["set"], "F2L")
        self.assertEqual(rows[0]["group"], "Basic")
        self.assertEqual(rows[0]["main"], "yes")
        self.assertTrue(rows[0]["valid"])
 
    def test_csv_without_header(self):
        rows = importers.parse_csv("F2L 1,U R U' R'\nF2L 2,y U' L' U L\n")
        self.assertEqual(rows[1]["case"], "F2L 2")
        self.assertEqual(rows[1]["alg"], "y U' L' U L")
 
    def test_csv_semicolon(self):
        rows = importers.parse_csv("case;alg\nSune;R U R' U R U2 R'\n")
        self.assertEqual(rows[0]["case"], "Sune")
 
    def test_json_list(self):
        rows, _ = importers.parse_json('[{"case": "Sune", "algs": ["R U R\' U R U2 R\'", "y2 L\' U\' L U\' L\' U2 L"]}]')
        self.assertEqual(len(rows), 2)
 
    def test_text(self):
        text = "F2L 1\nU R U' R'\ny U' L' U L\n\nF2L 2: R U R'  U' R U R'\nSome random sentence here\n"
        rows = importers.parse_text(text)
        self.assertEqual([(r["case"], r["alg"]) for r in rows], [
            ("F2L 1", "U R U' R'"), ("F2L 1", "y U' L' U L"), ("F2L 2", "R U R' U' R U R'")])
 
    def test_html(self):
        html = """<html><head><title>My algs</title><script>var R = "R U R' U'";</script></head><body>
          <h2>Basic inserts</h2>
          <div class="case"><h4>F2L 1</h4><ul><li>U R U' R'</li><li>y U' L' U L</li></ul></div>
          <div class="case"><h4>F2L 2</h4><div data-alg="y' U' R' U R"></div><p>R U R'  U' R U R'</p></div>
          <h2>Slot cases</h2><div><span>F2L 3</span><code>R U' R' U R U' R'</code></div>
        </body></html>"""
        rows, title = importers.parse_html(html)
        self.assertEqual(title, "My algs")
        got = [(r["group"], r["case"], r["alg"]) for r in rows]
        self.assertEqual(got, [
            ("Basic inserts", "F2L 1", "U R U' R'"),
            ("Basic inserts", "F2L 1", "y U' L' U L"),
            ("Basic inserts", "F2L 2", "y' U' R' U R"),
            ("Basic inserts", "F2L 2", "R U R' U' R U R'"),
            ("Slot cases", "F2L 3", "R U' R' U R U' R'"),
        ])
 
 
class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.TemporaryDirectory()
        cls.store = Store(os.path.join(cls.dir.name, "algorithms.json"))
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(cls.store))
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
 
    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.dir.cleanup()
 
    def call(self, method, path, body=None, headers=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method,
                                     headers={"Content-Type": "application/json", **(headers or {})})
        try:
            with urllib.request.urlopen(req) as r:
                raw = r.read().decode("utf-8")
                return r.status, (json.loads(raw) if "json" in r.headers.get("Content-Type", "") else raw)
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read().decode())
 
    def test_flow(self):
        status, page = self.call("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("Alg Manager", page)
        status, c = self.call("POST", "/api/cases", {"set": "f2l", "name": "API case", "algs": [{"alg": "R U R'"}]})
        self.assertEqual(status, 200)
        status, a = self.call("POST", f"/api/cases/{c['id']}/algs", {"alg": "R U R' U' R U R'", "main": True})
        self.assertEqual(status, 200)
        self.assertTrue(a["main"])
        status, err = self.call("POST", f"/api/cases/{c['id']}/algs", {"alg": "hello"})
        self.assertEqual(status, 400)
        self.assertIn("not valid", err["error"])
        status, prev = self.call("POST", "/api/import/preview", {"format": "csv", "text": "case,alg\nX,R U R' U'\n"})
        self.assertEqual(prev["rows"][0]["case"], "X")
        status, summary = self.call("POST", "/api/import/commit", {"rows": [dict(prev["rows"][0], set="OLL")]})
        self.assertEqual(summary["algs_added"], 1)
        status, csv_text = self.call("GET", "/api/export.csv")
        self.assertIn("API case", csv_text)
        status, db = self.call("GET", "/api/export.json")
        self.assertEqual(len(db["cases"]), 2)
        status, _ = self.call("DELETE", f"/api/cases/{c['id']}")
        self.assertEqual(status, 200)
 
    def test_publish(self):
        from algmanager import server
        old = server.PUBLISHED_PATH
        server.PUBLISHED_PATH = os.path.join(self.dir.name, "published", "algorithms.json")
        try:
            status, res = self.call("POST", "/api/publish", {})
            self.assertEqual(status, 200)
            with open(server.PUBLISHED_PATH, encoding="utf-8") as f:
                data = json.load(f)
            self.assertIn("published", data)
            self.assertEqual(len(data["cases"]), res["cases"])
            status, info = self.call("GET", "/api/info")
            self.assertEqual(info["published_at"], data["published"])
        finally:
            server.PUBLISHED_PATH = old
 
    def test_rejects_other_websites(self):
        status, err = self.call("POST", "/api/sets", {"name": "Evil"}, {"Origin": "https://evil.example"})
        self.assertEqual(status, 400)
 
    def test_static_path_traversal(self):
        status, page = self.call("GET", "/../algmanager/store.py")
        self.assertIn("<!DOCTYPE html>", page)
 
 
if __name__ == "__main__":
    unittest.main()
 