"""Reading algorithms from CSV, JSON, plain text and web pages, and writing exports."""
 
import csv
import io
import json
import re
import urllib.error
import urllib.request
from html.parser import HTMLParser
 
from . import notation
 
FIELDS = ["set", "group", "case", "alg", "main", "tags", "notes", "setup", "view"]
 
HEADER_ALIASES = {
    "set": "set", "puzzle set": "set", "alg set": "set", "algset": "set", "method": "set",
    "group": "group", "subgroup": "group", "sub group": "group", "category": "group",
    "subset": "group", "class": "group", "classification": "group",
    "case": "case", "name": "case", "case name": "case", "id": "case",
    "alg": "alg", "algorithm": "alg", "algs": "alg", "solution": "alg", "moves": "alg",
    "main": "main", "is main": "main", "main alg": "main", "learning": "main", "starred": "main", "star": "main", "favorite": "main", "favourite": "main",
    "tags": "tags", "tag": "tags", "labels": "tags",
    "notes": "notes", "note": "notes", "comment": "notes", "comments": "notes",
    "setup": "setup", "scramble": "setup", "setup moves": "setup",
    "view": "view",
}
 
# Text that looks like a case title, e.g. "F2L 12", "OLL 20", "ZBLL U 34", "Case 7", "Aa perm".
CASE_TITLE_RE = re.compile(
    r"^(?:(?:F2L|AF2L|OLL|PLL|ZBLL|COLL|CMLL|ELL|CLS|VLS|WV|SV|OLLCP|1LLL|ZBLS|"
    r"Advanced F2L|Four[- ]Sided F2L|Case)\b[\s#:\-]*[A-Za-z]{0,3}[\s#:\-]*\d{1,4}[a-z]?"
    r"|[A-Z][a-z]?[- ]?[Pp]erm|[A-Z][a-z]? Perm)$"
)
 
USER_AGENT = "Mozilla/5.0 (Macintosh; cubing-alg-manager local importer)"
 
 
class ImportProblem(ValueError):
    pass
 
 
def _clean_row(row):
    out = {k: str(row.get(k) if row.get(k) is not None else "").strip() for k in FIELDS}
    if isinstance(row.get("tags"), list):
        out["tags"] = ", ".join(str(t) for t in row["tags"])
    if isinstance(row.get("main"), bool):
        out["main"] = "yes" if row["main"] else ""
    out["alg"] = notation.tidy(out["alg"])
    out["valid"] = notation.is_valid(out["alg"])
    return out
 
 
# ---------------- CSV ----------------
def parse_csv(text):
    text = text.lstrip("﻿")
    if not text.strip():
        raise ImportProblem("The file is empty")
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    rows = [r for r in csv.reader(io.StringIO(text), dialect) if any(c.strip() for c in r)]
    if not rows:
        raise ImportProblem("No rows found")
    header = [HEADER_ALIASES.get(h.strip().lower()) for h in rows[0]]
    if "alg" in header:
        body = rows[1:]
        mapping = header
    else:
        # No header row: guess from the number of columns.
        width = max(len(r) for r in rows)
        guesses = {
            1: ["alg"],
            2: ["case", "alg"],
            3: ["set", "case", "alg"],
            4: ["set", "group", "case", "alg"],
        }
        mapping = guesses.get(width, ["set", "group", "case", "alg", "main", "tags", "notes", "setup"])
        body = rows
    out = []
    for r in body:
        row = {}
        for i, key in enumerate(mapping):
            if key and i < len(r):
                row[key] = r[i]
        out.append(_clean_row(row))
    return out
 
 
# ---------------- JSON ----------------
def db_to_rows(db):
    """Flatten a full database (our export format) into import rows."""
    set_names = {s["id"]: s["name"] for s in db.get("sets", [])}
    rows = []
    for case in db.get("cases", []):
        base = {
            "set": set_names.get(case.get("set"), case.get("set")),
            "group": case.get("group", ""),
            "case": case.get("name", ""),
            "setup": case.get("setup", ""),
            "view": case.get("view", ""),
        }
        algs = case.get("algs") or []
        if not algs:
            rows.append(_clean_row(dict(base, alg="")))
        for a in algs:
            rows.append(_clean_row(dict(base, alg=a.get("alg", ""), main=bool(a.get("main")),
                                        tags=a.get("tags", []), notes=a.get("notes", ""))))
    return rows
 
 
def parse_json(text):
    try:
        data = json.loads(text.lstrip("﻿"))
    except json.JSONDecodeError as e:
        raise ImportProblem(f"Not valid JSON ({e.msg}, line {e.lineno})")
    if isinstance(data, dict) and "cases" in data:
        return db_to_rows(data), data.get("sets", [])
    if isinstance(data, dict) and isinstance(data.get("rows"), list):
        data = data["rows"]
    if isinstance(data, list):
        rows = []
        for item in data:
            if isinstance(item, str):
                rows.append(_clean_row({"alg": item}))
            elif isinstance(item, dict):
                norm = {HEADER_ALIASES.get(str(k).strip().lower(), k): v for k, v in item.items()}
                if isinstance(norm.get("alg"), list):  # {"case": "X", "algs": [...]}
                    for i, a in enumerate(norm["alg"]):
                        rows.append(_clean_row(dict(norm, alg=a)))
                else:
                    rows.append(_clean_row(norm))
        return rows, []
    raise ImportProblem("JSON must be an exported database or a list of algorithm rows")
 
 
# ---------------- plain text / HTML ----------------
def extract_from_blocks(blocks):
    """blocks: list of (kind, text) where kind is 'heading' or 'text'.
 
    Returns import rows with case/group guessed from nearby titles."""
    rows, seen = [], set()
    case_name, group = "", ""
    for kind, text in blocks:
        text = re.sub(r"\s+", " ", text).strip()
        if not text:
            continue
        if CASE_TITLE_RE.match(text):
            case_name = text
            continue
        if notation.looks_like_alg(text):
            alg = notation.tidy(text)
            key = (case_name, notation.normalize(alg))
            if key in seen:
                continue
            seen.add(key)
            rows.append(_clean_row({"group": group, "case": case_name, "alg": alg}))
            continue
        if kind == "heading" and len(text) <= 60:
            group = text
            case_name = ""
    return rows
 
 
def parse_text(text):
    blocks = []
    for line in text.splitlines():
        # A line might hold "Case name: alg" or "Case name<TAB>alg".
        parts = re.split(r"\t|\s[:|–-]\s|:\s", line, maxsplit=1)
        if len(parts) == 2 and notation.looks_like_alg(parts[1]) and not notation.looks_like_alg(parts[0]):
            blocks.append(("text", parts[0]) if CASE_TITLE_RE.match(parts[0].strip()) else ("heading", parts[0]))
            blocks.append(("text", parts[1]))
        else:
            blocks.append(("text", line))
    rows = extract_from_blocks(blocks)
    # If nothing had a title, give each alg a numbered placeholder case.
    return rows
 
 
class _PageParser(HTMLParser):
    BLOCK_TAGS = {"p", "div", "li", "td", "th", "tr", "br", "span", "h1", "h2", "h3",
                  "h4", "h5", "h6", "section", "article", "a", "button", "label", "code", "pre"}
    HEADINGS = {"h1", "h2", "h3", "h4", "h5", "h6"}
    SKIP = {"script", "style", "noscript", "svg", "head", "template"}
 
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = []
        self.buf = []
        self.stack = []
        self.skip_depth = 0
        self.title = ""
        self._in_title = False
 
    def _flush(self):
        text = "".join(self.buf).strip()
        self.buf = []
        if text:
            kind = "heading" if any(t in self.HEADINGS for t in self.stack) else "text"
            self.blocks.append((kind, text))
 
    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self._in_title = True
        if tag in self.SKIP:
            self.skip_depth += 1
            return
        if tag in self.BLOCK_TAGS:
            self._flush()
        if tag not in ("br",):
            self.stack.append(tag)
        for name, value in attrs:
            if value and ("alg" in name.lower()) and name.lower() not in ("align", "valign"):
                self.blocks.append(("text", value))
 
    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag in self.SKIP:
            self.skip_depth = max(0, self.skip_depth - 1)
            return
        if tag in self.BLOCK_TAGS:
            self._flush()
        if tag in self.stack:
            while self.stack and self.stack.pop() != tag:
                pass
 
    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self.skip_depth:
            return
        self.buf.append(data)
 
 
def parse_html(html):
    p = _PageParser()
    p.feed(html)
    p.close()
    p._flush()
    return extract_from_blocks(p.blocks), p.title.strip()
 
 
def fetch_url(url, timeout=20):
    """Download a page (on the user's own computer) and pull algorithms from it."""
    url = (url or "").strip()
    if not re.match(r"^https?://", url, re.I):
        url = "https://" + url
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            ctype = resp.headers.get("Content-Type", "")
            raw = resp.read(10 * 1024 * 1024)
            charset = resp.headers.get_content_charset() or "utf-8"
    except urllib.error.HTTPError as e:
        raise ImportProblem(f"The website answered with error {e.code} ({e.reason})")
    except urllib.error.URLError as e:
        if "CERTIFICATE_VERIFY_FAILED" in str(e.reason):
            raise ImportProblem(
                "Python could not check the website's security certificate. If you installed Python from "
                "python.org, open Applications > Python 3.x and double-click 'Install Certificates.command', "
                "then try again.")
        raise ImportProblem(f"Could not reach the website: {e.reason}")
    except Exception as e:  # timeouts, bad URLs
        raise ImportProblem(f"Could not download the page: {e}")
    text = raw.decode(charset, errors="replace")
    path = url.lower().split("?")[0]
    if "json" in ctype or path.endswith(".json"):
        rows, _ = parse_json(text)
        return rows, url
    if "csv" in ctype or path.endswith(".csv") or path.endswith(".tsv"):
        return parse_csv(text), url
    if "html" in ctype or "<html" in text[:2000].lower():
        rows, title = parse_html(text)
        return rows, title or url
    return parse_text(text), url
 
 
# ---------------- export ----------------
def export_csv(db):
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(FIELDS)
    for row in db_to_rows(db):
        w.writerow([row[k] for k in FIELDS])
    return out.getvalue()
 