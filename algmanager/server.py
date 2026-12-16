"""A tiny local web server: serves the web page and a JSON API for the database.

It uses only Python's standard library, so there is nothing extra to install.
"""

import json
import mimetypes
import os
import posixpath
from datetime import date, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

from . import importers
from . import __version__
from .store import MAX_BACKUPS, Store, StoreError

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC_DIR = os.path.join(ROOT_DIR, "static")
# The read-only website (index.html in the project folder) shows this file.
PUBLISHED_PATH = os.path.join(ROOT_DIR, "published", "algorithms.json")


def published_at():
    """When the website data was last published (from the file itself), or None."""
    try:
        with open(PUBLISHED_PATH, encoding="utf-8") as f:
            return json.load(f).get("published")
    except (OSError, ValueError, AttributeError):
        return None


def publish(store):
    """Write a copy of the database for the read-only website."""
    data = store.snapshot()
    data["published"] = datetime.now().isoformat(timespec="seconds")
    os.makedirs(os.path.dirname(PUBLISHED_PATH), exist_ok=True)
    tmp = PUBLISHED_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
        f.write("\n")
    os.replace(tmp, PUBLISHED_PATH)
    return {"path": os.path.relpath(PUBLISHED_PATH, ROOT_DIR), "cases": len(data["cases"]),
            "published_at": data["published"]}
MAX_BODY = 20 * 1024 * 1024


def make_handler(store):
    class Handler(BaseHTTPRequestHandler):
        server_version = "CubingAlgManager/1.0"

        def log_message(self, fmt, *args):  # keep the terminal quiet
            pass

        # ---------- helpers ----------
        def _send(self, status, body, ctype="application/json; charset=utf-8", extra=None):
            if isinstance(body, (dict, list)):
                body = json.dumps(body, ensure_ascii=False)
            if isinstance(body, str):
                body = body.encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _json_body(self):
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY:
                raise StoreError("Request is too large")
            raw = self.rfile.read(length) if length else b"{}"
            try:
                data = json.loads(raw.decode("utf-8") or "{}")
            except (ValueError, UnicodeDecodeError):
                raise StoreError("Request body is not valid JSON")
            if not isinstance(data, dict):
                raise StoreError("Request body must be a JSON object")
            return data

        def _local_only(self):
            # Only accept browser requests coming from this same app, so other
            # websites open in the browser cannot change the database.
            origin = self.headers.get("Origin")
            if origin:
                host = urlparse(origin).hostname
                if host not in ("127.0.0.1", "localhost"):
                    raise StoreError("Requests from other websites are not allowed")

        def _route(self, method):
            path = urlparse(self.path).path
            if not path.startswith("/api/"):
                if method in ("GET", "HEAD"):
                    return self._static(path)
                return self._send(404, {"error": "Not found"})
            try:
                if method != "GET":
                    self._local_only()
                return self._api(method, path)
            except (StoreError, importers.ImportProblem) as e:
                return self._send(400, {"error": str(e)})
            except Exception as e:  # never crash the server on a bad request
                return self._send(500, {"error": f"Unexpected error: {e}"})

        def do_GET(self):
            self._route("GET")

        def do_HEAD(self):
            self._route("HEAD")

        def do_POST(self):
            self._route("POST")

        def do_PATCH(self):
            self._route("PATCH")

        def do_DELETE(self):
            self._route("DELETE")

        # ---------- static files ----------
        def _static(self, path):
            path = posixpath.normpath(unquote(path)).lstrip("/")
            if path in ("", "."):
                path = "index.html"
            full = os.path.realpath(os.path.join(STATIC_DIR, path))
            if not full.startswith(os.path.realpath(STATIC_DIR) + os.sep) or not os.path.isfile(full):
                # Single-page app: unknown paths get the main page.
                full = os.path.join(STATIC_DIR, "index.html")
            ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/javascript",):
                ctype += "; charset=utf-8"
            with open(full, "rb") as f:
                self._send(200, f.read(), ctype)

        # ---------- API ----------
        def _api(self, method, path):
            parts = [p for p in path.split("/")[2:] if p]
            stamp = date.today().isoformat()

            if method == "GET" and parts == ["info"]:
                return self._send(200, {"data_path": store.path, "backup_dir": store.backup_dir,
                                        "max_backups": MAX_BACKUPS, "version": __version__,
                                        "published_at": published_at()})
            if method == "GET" and parts == ["db"]:
                return self._send(200, store.snapshot())
            if method == "GET" and parts == ["export.json"]:
                body = json.dumps(store.snapshot(), indent=2, ensure_ascii=False)
                return self._send(200, body, "application/json; charset=utf-8", {
                    "Content-Disposition": f'attachment; filename="algorithms-{stamp}.json"'})
            if method == "GET" and parts == ["export.csv"]:
                body = "﻿" + importers.export_csv(store.snapshot())  # BOM so Excel/Numbers read UTF-8
                return self._send(200, body, "text/csv; charset=utf-8", {
                    "Content-Disposition": f'attachment; filename="algorithms-{stamp}.csv"'})

            data = self._json_body() if method in ("POST", "PATCH") else {}

            # Sets
            if parts == ["sets"] and method == "POST":
                return self._send(200, store.add_set(data.get("name"), data.get("diagram")))
            if len(parts) == 2 and parts[0] == "sets":
                if method == "PATCH":
                    return self._send(200, store.update_set(parts[1], data))
                if method == "DELETE":
                    store.delete_set(parts[1])
                    return self._send(200, {"ok": True})

            # Cases
            if parts == ["cases"] and method == "POST":
                return self._send(200, store.add_case(data))
            if len(parts) == 2 and parts[0] == "cases":
                if method == "PATCH":
                    return self._send(200, store.update_case(parts[1], data))
                if method == "DELETE":
                    store.delete_case(parts[1])
                    return self._send(200, {"ok": True})

            # Algorithms
            if len(parts) == 3 and parts[0] == "cases" and parts[2] == "algs" and method == "POST":
                return self._send(200, store.add_alg(parts[1], data))
            if len(parts) == 4 and parts[0] == "cases" and parts[2] == "algs":
                if method == "PATCH":
                    return self._send(200, store.update_alg(parts[1], parts[3], data))
                if method == "DELETE":
                    store.delete_alg(parts[1], parts[3])
                    return self._send(200, {"ok": True})

            # Publish a read-only copy for the website
            if parts == ["publish"] and method == "POST":
                return self._send(200, publish(store))

            # Import: first preview, then commit
            if parts == ["import", "preview"] and method == "POST":
                fmt = data.get("format")
                text = data.get("text") or ""
                source = ""
                if fmt == "csv":
                    rows = importers.parse_csv(text)
                elif fmt == "json":
                    rows, _sets = importers.parse_json(text)
                elif fmt == "text":
                    rows = importers.parse_text(text)
                elif fmt == "url":
                    rows, source = importers.fetch_url(data.get("url"))
                else:
                    raise StoreError("Unknown import format")
                return self._send(200, {"rows": rows, "source": source})
            if parts == ["import", "commit"] and method == "POST":
                rows = data.get("rows")
                if not isinstance(rows, list):
                    raise StoreError("Nothing to import")
                return self._send(200, store.import_rows(rows, bool(data.get("replace_main"))))

            return self._send(404, {"error": "Unknown API endpoint"})

    return Handler


def run(data_path, host="127.0.0.1", port=8765, open_browser=True):
    store = Store(data_path)
    server = None
    for p in range(port, port + 20):
        try:
            server = ThreadingHTTPServer((host, p), make_handler(store))
            port = p
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit(f"Could not find a free port between {port} and {port + 19}")
    url = f"http://localhost:{port}/"
    print("\n  Cubing Algorithm Manager is running.")
    print(f"  Open this address in your browser:  {url}")
    print(f"  Your algorithms are saved in:       {store.path}")
    print("  To stop the app, press Ctrl+C in this window (or just close it).\n")
    if open_browser:
        import threading
        import webbrowser
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Stopped. Bye!")
    finally:
        server.server_close()

