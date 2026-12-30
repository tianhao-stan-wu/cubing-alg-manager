"""The algorithm database: one JSON file on disk, plus helpers to change it safely."""
 
import copy
import re
import json
import os
import shutil
import threading
import time
import uuid
from datetime import datetime
 
from . import notation
 
FORMAT_NAME = "cubing-alg-manager"
FORMAT_VERSION = 1
MAX_BACKUPS = 3  # how many old versions to keep in data/backups
 
# Diagram styles: how a case picture is drawn.
#   f2l - 3D-style view of the cube, last-layer pieces greyed out
#   oll - top view, only the top colour shown (orientation)
#   ll  - top view with full colours (PLL, ZBLL, ...)
DIAGRAM_TYPES = ("f2l", "oll", "ll")
 
DEFAULT_SETS = [
    {"id": "f2l", "name": "F2L", "diagram": "f2l"},
    {"id": "af2l", "name": "Advanced F2L", "diagram": "f2l"},
    {"id": "4sf2l", "name": "Four-Sided F2L", "diagram": "f2l"},
    {"id": "oll", "name": "OLL", "diagram": "oll"},
    {"id": "pll", "name": "PLL", "diagram": "ll"},
    {"id": "zbll", "name": "ZBLL", "diagram": "ll"},
]
 
# Where the F2L slot is shown in the 3D diagram. "" = automatic: the slot the algorithm solves.
VIEWS = ("", "FR", "FL", "BL", "BR")
 
 
class StoreError(ValueError):
    """A request that cannot be applied (bad input, unknown id, ...)."""
 
 
def new_id():
    return uuid.uuid4().hex[:12]
 
 
def now():
    return datetime.now().isoformat(timespec="seconds")
 
 
def empty_db():
    return {
        "format": FORMAT_NAME,
        "version": FORMAT_VERSION,
        "sets": [dict(s) for s in DEFAULT_SETS],
        "cases": [],
    }
 
 
def guess_diagram(set_name):
    name = (set_name or "").lower()
    if "f2l" in name or "slot" in name or "pair" in name:
        return "f2l"
    if re.search(r"\boll\b", name):
        return "oll"
    return "ll"
 
 
def _clean_tags(tags):
    if tags is None:
        return []
    if isinstance(tags, str):
        tags = tags.replace(";", ",").split(",")
    out = []
    for t in tags:
        t = str(t).strip()
        if t and t not in out:
            out.append(t)
    return out
 
 
def _truthy(value):
    if isinstance(value, bool):
        return value
    return str(value or "").strip().lower() in ("1", "true", "yes", "y", "x", "main", "*")
 
 
class Store:
    def __init__(self, path):
        self.path = os.path.abspath(path)
        self.backup_dir = os.path.join(os.path.dirname(self.path), "backups")
        self.lock = threading.RLock()
        self.db = self._load()
 
    # ---------- file handling ----------
    def _load(self):
        if not os.path.exists(self.path):
            db = empty_db()
            self._write(db)
            return db
        with open(self.path, "r", encoding="utf-8") as f:
            db = json.load(f)
        if not isinstance(db, dict) or "cases" not in db:
            raise RuntimeError(f"{self.path} is not a cubing-alg-manager database")
        db.setdefault("sets", [])
        db.setdefault("format", FORMAT_NAME)
        db.setdefault("version", FORMAT_VERSION)
        for case in db["cases"]:
            case.setdefault("algs", [])
            case.setdefault("group", "")
            case.setdefault("setup", "")
            # Version 1 stored "FR" as the default; it now means "automatic" ("").
            if case.get("view", "FR") == "FR":
                case["view"] = ""
            case.setdefault("notes", "")
        return db
 
    def _write(self, db):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(db, f, indent=2, ensure_ascii=False)
            f.write("\n")
        os.replace(tmp, self.path)
 
    def _backup(self):
        if not os.path.exists(self.path):
            return
        os.makedirs(self.backup_dir, exist_ok=True)
        stamp = time.strftime("%Y%m%d-%H%M%S")
        dest = os.path.join(self.backup_dir, f"algorithms-{stamp}.json")
        if not os.path.exists(dest):
            shutil.copy2(self.path, dest)
        backups = sorted(f for f in os.listdir(self.backup_dir) if f.endswith(".json"))
        for old in backups[:-MAX_BACKUPS]:
            os.remove(os.path.join(self.backup_dir, old))
 
    def save(self):
        self._backup()
        self._write(self.db)
 
    def snapshot(self):
        with self.lock:
            return copy.deepcopy(self.db)
 
    # ---------- lookups ----------
    def get_set(self, key):
        key_l = str(key or "").strip().lower()
        for s in self.db["sets"]:
            if s["id"].lower() == key_l or s["name"].lower() == key_l:
                return s
        return None
 
    def get_case(self, case_id):
        for c in self.db["cases"]:
            if c["id"] == case_id:
                return c
        raise StoreError("Case not found")
 
    def names_per_group(self, set_id):
        """Four-Sided F2L reuses the names FR/FL/BL/BR in every group (one group per F2L case),
        so there a case name only has to be unique within its group."""
        s = self.get_set(set_id) or {}
        return s.get("id") == "4sf2l" or bool(re.search(r"four|4.?sided", s.get("name", ""), re.I))
 
    def find_case(self, set_id, name, group=None):
        name_l = str(name or "").strip().lower()
        by_group = group is not None and self.names_per_group(set_id)
        group_l = str(group or "").strip().lower()
        for c in self.db["cases"]:
            if c["set"] == set_id and c["name"].strip().lower() == name_l:
                if by_group and (c.get("group") or "").strip().lower() != group_l:
                    continue
                return c
        return None
 
    def _where(self, s, group):
        if self.names_per_group(s["id"]):
            return f'{s["name"]} / {group or "no group"}'
        return s["name"]
 
    @staticmethod
    def get_alg(case, alg_id):
        for a in case["algs"]:
            if a["id"] == alg_id:
                return a
        raise StoreError("Algorithm not found")
 
    # ---------- sets ----------
    def add_set(self, name, diagram=None):
        with self.lock:
            name = str(name or "").strip()
            if not name:
                raise StoreError("Set name is required")
            if self.get_set(name):
                raise StoreError(f'A set called "{name}" already exists')
            diagram = diagram if diagram in DIAGRAM_TYPES else guess_diagram(name)
            base = "".join(ch for ch in name.lower() if ch.isalnum()) or "set"
            sid, n = base, 2
            while any(s["id"] == sid for s in self.db["sets"]):
                sid, n = f"{base}{n}", n + 1
            s = {"id": sid, "name": name, "diagram": diagram}
            self.db["sets"].append(s)
            self.save()
            return s
 
    def update_set(self, set_id, fields):
        with self.lock:
            s = self.get_set(set_id)
            if not s:
                raise StoreError("Set not found")
            if "name" in fields:
                name = str(fields["name"]).strip()
                other = self.get_set(name)
                if not name or (other and other is not s):
                    raise StoreError("Invalid or duplicate set name")
                s["name"] = name
            if fields.get("diagram") in DIAGRAM_TYPES:
                s["diagram"] = fields["diagram"]
            self.save()
            return s
 
    def delete_set(self, set_id):
        with self.lock:
            s = self.get_set(set_id)
            if not s:
                raise StoreError("Set not found")
            self.db["sets"].remove(s)
            self.db["cases"] = [c for c in self.db["cases"] if c["set"] != s["id"]]
            self.save()
 
    # ---------- cases ----------
    def _apply_case_fields(self, case, fields):
        if "name" in fields:
            name = str(fields["name"]).strip()
            if not name:
                raise StoreError("Case name is required")
            case["name"] = name
        if "set" in fields:
            s = self.get_set(fields["set"])
            if not s:
                raise StoreError("Unknown set")
            case["set"] = s["id"]
        if "group" in fields:
            case["group"] = str(fields["group"] or "").strip()
        if "setup" in fields:
            setup = notation.tidy(fields["setup"])
            if setup and not notation.is_valid(setup):
                raise StoreError("Setup moves are not valid notation")
            case["setup"] = setup
        if "view" in fields:
            if fields["view"] not in VIEWS:
                raise StoreError("Unknown diagram view")
            case["view"] = fields["view"]
        if "notes" in fields:
            case["notes"] = str(fields["notes"] or "")
        if "order" in fields:
            case["order"] = int(fields["order"])
 
    def add_case(self, fields):
        with self.lock:
            s = self.get_set(fields.get("set"))
            if not s:
                raise StoreError("Unknown set")
            name = str(fields.get("name") or "").strip()
            if not name:
                raise StoreError("Case name is required")
            group = str(fields.get("group") or "").strip()
            if self.find_case(s["id"], name, group):
                raise StoreError(f'"{name}" already exists in {self._where(s, group)}')
            case = {
                "id": new_id(), "set": s["id"], "group": "", "name": name,
                "setup": "", "view": "", "notes": "", "algs": [],
                "order": self._next_order(s["id"]),
            }
            self._apply_case_fields(case, {k: v for k, v in fields.items() if k != "algs"})
            for a in fields.get("algs") or []:
                self._add_alg(case, a)
            self.db["cases"].append(case)
            self.save()
            return case
 
    def _next_order(self, set_id):
        orders = [c.get("order", 0) for c in self.db["cases"] if c["set"] == set_id]
        return (max(orders) + 1) if orders else 1
 
    def update_case(self, case_id, fields):
        with self.lock:
            case = self.get_case(case_id)
            new_name = fields.get("name", case["name"])
            new_set = self.get_set(fields.get("set", case["set"]))
            if new_set:
                new_group = str(fields.get("group", case.get("group", "")) or "").strip()
                other = self.find_case(new_set["id"], new_name, new_group)
                if other and other is not case:
                    raise StoreError(f'"{new_name}" already exists in {self._where(new_set, new_group)}')
            self._apply_case_fields(case, fields)
            self.save()
            return case
 
    def delete_case(self, case_id):
        with self.lock:
            case = self.get_case(case_id)
            self.db["cases"].remove(case)
            self.save()
 
    # ---------- algorithms ----------
    def _add_alg(self, case, fields):
        alg = notation.tidy(fields.get("alg"))
        if not notation.is_valid(alg):
            raise StoreError(f'"{alg}" is not valid cube notation')
        norm = notation.normalize(alg)
        for existing in case["algs"]:
            if notation.normalize(existing["alg"]) == norm:
                return existing, False
        entry = {
            "id": new_id(), "alg": alg, "main": False,
            "tags": _clean_tags(fields.get("tags")),
            "notes": str(fields.get("notes") or ""), "added": now(),
        }
        case["algs"].append(entry)
        if _truthy(fields.get("main")):
            self._set_main(case, entry)
        return entry, True
 
    @staticmethod
    def _set_main(case, entry):
        # "main" = starred / in Learning. A case can have several starred algs.
        entry["main"] = True
 
    def add_alg(self, case_id, fields):
        with self.lock:
            case = self.get_case(case_id)
            entry, created = self._add_alg(case, fields)
            if not created:
                raise StoreError("This algorithm is already listed for this case")
            self.save()
            return entry
 
    def update_alg(self, case_id, alg_id, fields):
        with self.lock:
            case = self.get_case(case_id)
            entry = self.get_alg(case, alg_id)
            if "alg" in fields:
                alg = notation.tidy(fields["alg"])
                if not notation.is_valid(alg):
                    raise StoreError(f'"{alg}" is not valid cube notation')
                norm = notation.normalize(alg)
                for other in case["algs"]:
                    if other is not entry and notation.normalize(other["alg"]) == norm:
                        raise StoreError("This algorithm is already listed for this case")
                entry["alg"] = alg
            if "tags" in fields:
                entry["tags"] = _clean_tags(fields["tags"])
            if "notes" in fields:
                entry["notes"] = str(fields["notes"] or "")
            if "main" in fields:
                if _truthy(fields["main"]):
                    self._set_main(case, entry)
                else:
                    entry["main"] = False
            if "move" in fields:  # reorder: -1 up, +1 down
                i = case["algs"].index(entry)
                j = i + (1 if int(fields["move"]) > 0 else -1)
                if 0 <= j < len(case["algs"]):
                    case["algs"][i], case["algs"][j] = case["algs"][j], case["algs"][i]
            self.save()
            return entry
 
    def delete_alg(self, case_id, alg_id):
        with self.lock:
            case = self.get_case(case_id)
            entry = self.get_alg(case, alg_id)
            case["algs"].remove(entry)
            self.save()
 
    # ---------- import ----------
    def import_rows(self, rows, replace_main=False):
        """Merge rows into the database.
 
        Each row is a dict with: set, group, case, alg, and optionally main, tags,
        notes, setup, view. Missing sets and cases are created. Algorithms that
        are already listed for a case are skipped.
        """
        summary = {"sets_created": 0, "cases_created": 0, "algs_added": 0,
                   "algs_skipped": 0, "errors": []}
        with self.lock:
            for n, row in enumerate(rows, start=1):
                try:
                    self._import_row(row, summary, replace_main)
                except StoreError as e:
                    summary["errors"].append(f"Row {n}: {e}")
            summary.pop("_cleared", None)
            self.save()
        return summary
 
    def _import_row(self, row, summary, replace_main):
        set_name = str(row.get("set") or "").strip()
        case_name = str(row.get("case") or "").strip()
        alg = notation.tidy(row.get("alg"))
        if not set_name:
            raise StoreError("missing set")
        if not case_name:
            raise StoreError("missing case name")
        s = self.get_set(set_name)
        if not s:
            base = "".join(ch for ch in set_name.lower() if ch.isalnum()) or "set"
            sid, k = base, 2
            while any(x["id"] == sid for x in self.db["sets"]):
                sid, k = f"{base}{k}", k + 1
            diagram = row.get("diagram") if row.get("diagram") in DIAGRAM_TYPES else guess_diagram(set_name)
            s = {"id": sid, "name": set_name, "diagram": diagram}
            self.db["sets"].append(s)
            summary["sets_created"] += 1
        case = self.find_case(s["id"], case_name, str(row.get("group") or "").strip())
        if not case:
            case = {"id": new_id(), "set": s["id"], "group": "", "name": case_name,
                    "setup": "", "view": "", "notes": "", "algs": [],
                    "order": self._next_order(s["id"])}
            self.db["cases"].append(case)
            summary["cases_created"] += 1
        fields = {}
        if row.get("group") and not case["group"]:
            fields["group"] = row["group"]
        if row.get("setup") and not case["setup"]:
            fields["setup"] = row["setup"]
        if row.get("view") in VIEWS and row.get("view") and not case["view"]:
            fields["view"] = row["view"]
        if row.get("case_notes") and not case["notes"]:
            fields["notes"] = row["case_notes"]
        if fields:
            self._apply_case_fields(case, fields)
        if not alg:
            return  # a row may just create/describe a case
        wants_main = _truthy(row.get("main"))
        if wants_main and replace_main and case["id"] not in summary.setdefault("_cleared", set()):
            # first starred row for this case in this import: clear its old stars
            for a in case["algs"]:
                a["main"] = False
            summary["_cleared"].add(case["id"])
        entry, created = self._add_alg(case, {
            "alg": alg, "tags": row.get("tags"), "notes": row.get("notes"),
            "main": wants_main,
        })
        if wants_main:
            entry["main"] = True
        if created:
            summary["algs_added"] += 1
        else:
            summary["algs_skipped"] += 1
            extra = _clean_tags(row.get("tags"))
            entry["tags"] = _clean_tags(entry["tags"] + extra)
 