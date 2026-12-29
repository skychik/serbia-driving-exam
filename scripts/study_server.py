#!/usr/bin/env python3
"""Zero-dependency local HTTP server for the Serbian Driving Exam study app.

Security & persistence guarantees:
- Loopback-only binding (127.0.0.1) with strict Origin + Host + port verification
- Explicit public static file allowlist (no repo metadata, scripts, ignored files, or directory listings)
- Mutable personal state stored in git-ignored local_state/ directory
- Client-supplied stable UUIDs preserved idempotently for custom entries & inbox items
- Per-question timestamped progress merge with deletion tombstones (multi-tab & offline safe)
"""

import http.server
import json
import os
import re
import socketserver
import threading
import time
import urllib.parse
import uuid

ROOT = os.path.realpath(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DATA_DIR = os.path.join(ROOT, "data")
STATE_DIR = os.path.join(ROOT, "local_state")
PORT = int(os.environ.get("STUDY_PORT", "8765"))
MAX_BODY_BYTES = 2 * 1024 * 1024  # 2 MiB

ALLOWED_EXACT_FILES = {
    "/": "study_app.html",
    "/index.html": "index.html",
    "/study_app.html": "study_app.html",
    "/assets/favicon.svg": "assets/favicon.svg",
    "/assets/favicon.png": "assets/favicon.png",
    "/assets/apple-touch-icon.png": "assets/apple-touch-icon.png",
    "/data/all_questions.json": "data/all_questions.json",
    "/data/glossary_all.json": "data/glossary_all.json",
    "/data/vocabulary_all.json": "data/vocabulary_all.json",
    "/data/signs_all.json": "data/signs_all.json",
    "/data/ru_translations.json": "data/ru_translations.json",
    "/data/taxonomy.json": "data/taxonomy.json",
}
ALLOWED_PREFIX_EXTS = {
    "/assets/": (".js", ".css"),
    "/images/": (".jpg", ".jpeg", ".png", ".webp"),
}
SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")

WRITE_LOCK = threading.Lock()
NOTE_BUCKETS = ("terms", "words", "questions", "subareas", "signs")
EMPTY_NOTES = {"terms": {}, "words": {}, "questions": {}, "subareas": {}, "signs": {}, "customTerms": [], "customWords": []}
EMPTY_PROGRESS = {"answered": {}, "marked": {}, "completedSubareas": []}

_questions_cache = {"mtime": None, "data": None}


def ensure_state_dir():
    os.makedirs(STATE_DIR, exist_ok=True)


def read_data_json(filename, default=None):
    path = os.path.join(DATA_DIR, filename)
    if not os.path.exists(path):
        return default if default is not None else {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def read_state_json(filename, default):
    ensure_state_dir()
    path = os.path.join(STATE_DIR, filename)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    # One-time migration fallback if legacy data/<filename> has user content
    legacy = os.path.join(DATA_DIR, filename)
    if os.path.exists(legacy):
        try:
            with open(legacy, encoding="utf-8") as f:
                data = json.load(f)
            return data
        except Exception:
            pass
    return json.loads(json.dumps(default))


def write_state_json(filename, payload):
    ensure_state_dir()
    path = os.path.join(STATE_DIR, filename)
    tmp = f"{path}.{threading.get_ident()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def read_all_questions():
    """all_questions.json is ~2.7 MB: cache parsed JSON until mtime changes."""
    path = os.path.join(DATA_DIR, "all_questions.json")
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return {"areas": []}
    if _questions_cache["mtime"] != mtime:
        _questions_cache["data"] = read_data_json("all_questions.json", {"areas": []})
        _questions_cache["mtime"] = mtime
    return _questions_cache["data"]


def clean_id(raw_id):
    if isinstance(raw_id, str) and SAFE_ID_RE.match(raw_id):
        return raw_id
    return str(uuid.uuid4())


def sanitize_str_list(val):
    if not isinstance(val, list):
        return []
    return [str(x).strip() for x in val if isinstance(x, (str, int, float)) and str(x).strip()]


def merge_progress_map(server_map, incoming_map):
    """Per-key last-write-wins merge supporting deletion tombstones ({deleted: true, t: ms})."""
    out = dict(server_map) if isinstance(server_map, dict) else {}
    if not isinstance(incoming_map, dict):
        return out
    for k, v in incoming_map.items():
        key = str(k)
        if not isinstance(v, dict):
            continue
        inc_t = int(v.get("t", 0) or 0)
        cur = out.get(key)
        cur_t = int(cur.get("t", 0) or 0) if isinstance(cur, dict) else 0
        if cur is None or inc_t >= cur_t:
            out[key] = v
    return out


class StudyHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        pass

    def list_directory(self, path):
        self.send_error(403, "Directory listing disabled")
        return None

    def end_headers(self):
        if self.path.startswith("/images/"):
            self.send_header("Cache-Control", "max-age=86400")
        elif not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _port(self):
        return getattr(self.server, "server_port", PORT)

    def _host_ok(self):
        host_hdr = (self.headers.get("Host") or "").strip()
        if not host_hdr:
            return False
        parsed = urllib.parse.urlparse(f"http://{host_hdr}")
        if parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
            return False
        port = parsed.port if parsed.port is not None else 80
        return port == self._port()

    def _origin_ok(self):
        """Accept writes only from exact loopback origin matching this server's port."""
        if not self._host_ok():
            return False
        origin = (self.headers.get("Origin") or "").strip()
        if not origin:
            return True
        parsed = urllib.parse.urlparse(origin)
        if parsed.scheme not in ("http", "https"):
            return False
        if parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
            return False
        port = parsed.port if parsed.port is not None else (443 if parsed.scheme == "https" else 80)
        return port == self._port()

    def _resolve_public_static(self, raw_path):
        """Return safe relative path for allowed public static files, or None."""
        norm_path = urllib.parse.unquote(raw_path)
        if "\x00" in norm_path or "\\" in norm_path:
            return None
        if norm_path in ALLOWED_EXACT_FILES:
            rel = ALLOWED_EXACT_FILES[norm_path]
        else:
            rel = None
            for prefix, exts in ALLOWED_PREFIX_EXTS.items():
                if norm_path.startswith(prefix):
                    rest = norm_path[len(prefix):]
                    # Reject nested traversal, hidden dotfiles, or disallowed extensions
                    if not rest or "/" in rest or rest.startswith(".") or not rest.lower().endswith(exts):
                        return None
                    rel = prefix.lstrip("/") + rest
                    break
        if not rel:
            return None
        full = os.path.realpath(os.path.join(ROOT, rel))
        if not (full == ROOT or full.startswith(ROOT + os.sep)):
            return None
        if not os.path.isfile(full):
            return None
        return "/" + rel

    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self):
        raw_len = self.headers.get("Content-Length", "0")
        try:
            length = int(raw_len)
        except ValueError:
            raise ValueError("Invalid Content-Length")
        if length < 0:
            raise ValueError("Negative Content-Length")
        if length > MAX_BODY_BYTES:
            raise OverflowError("Request body exceeds 2 MiB limit")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON object expected")
        return data

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            return self._send_json({"ok": True, "server": "study_server", "port": self._port()})

        if path == "/api/bundle":
            all_q = read_all_questions()
            areas_meta = [
                {
                    "order": a["order"],
                    "id": a["id"],
                    "name_cyr": a["name_cyr"],
                    "questionCount": a["questionCount"],
                    "subcategories": [
                        {
                            "id": s["id"],
                            "name_cyr": s["name_cyr"],
                            "questionCount": s["questionCount"],
                            "note": s.get("note", ""),
                        }
                        for s in a["subcategories"]
                    ],
                }
                for a in all_q.get("areas", [])
            ]
            return self._send_json({
                "source": all_q.get("source"),
                "areas": areas_meta,
                "glossary": read_data_json("glossary_all.json", {"terms": []}),
                "vocab": read_data_json("vocabulary_all.json", {"categories": [], "words": []}),
                "signs": read_data_json("signs_all.json", {"categories": [], "signs": []}),
                "notes": {**EMPTY_NOTES, **read_state_json("user_notes.json", EMPTY_NOTES)},
                "inbox": read_state_json("agent_inbox.json", {"items": []}),
                "progress": {**EMPTY_PROGRESS, **read_state_json("progress.json", EMPTY_PROGRESS)},
            })

        if path == "/api/questions":
            qs = urllib.parse.parse_qs(parsed.query)
            area_id = qs.get("areaId", [None])[0]
            sub_id = qs.get("subId", [None])[0]
            all_q = read_all_questions()
            out = []
            for a in all_q.get("areas", []):
                if area_id and area_id != "ALL" and a["id"] != area_id:
                    continue
                for s in a["subcategories"]:
                    if sub_id and sub_id != "ALL" and s["id"] != sub_id:
                        continue
                    for q in s.get("questions", []):
                        out.append({**q, "areaId": a["id"], "subId": s["id"], "subName": s["name_cyr"]})
            return self._send_json({"count": len(out), "questions": out})

        if path == "/api/inbox":
            return self._send_json(read_state_json("agent_inbox.json", {"items": []}))

        if path == "/api/notes":
            return self._send_json({**EMPTY_NOTES, **read_state_json("user_notes.json", EMPTY_NOTES)})

        if path == "/api/progress":
            return self._send_json({**EMPTY_PROGRESS, **read_state_json("progress.json", EMPTY_PROGRESS)})

        safe_rel = self._resolve_public_static(path)
        if not safe_rel:
            return self.send_error(404, "Not found")
        self.path = safe_rel
        return super().do_GET()

    def do_HEAD(self):
        parsed = urllib.parse.urlparse(self.path)
        safe_rel = self._resolve_public_static(parsed.path)
        if not safe_rel:
            return self.send_error(404, "Not found")
        self.path = safe_rel
        return super().do_HEAD()

    def do_POST(self):
        if not self._origin_ok():
            return self._send_json({"error": "Cross-origin or invalid-host write refused"}, status=403)
        try:
            body = self._read_body()
        except OverflowError as e:
            return self._send_json({"error": str(e)}, status=413)
        except Exception as e:
            return self._send_json({"error": f"Invalid JSON: {e}"}, status=400)

        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        with WRITE_LOCK:
            return self._handle_post(path, body)

    def _handle_post(self, path, body):
        if path.startswith("/api/inbox/"):
            item_id = urllib.parse.unquote(path[len("/api/inbox/"):])
            inbox = read_state_json("agent_inbox.json", {"items": []})
            for item in inbox.get("items", []):
                if item.get("id") == item_id:
                    for field in ("agentAnswer", "status", "userQuestion"):
                        if field in body:
                            if not isinstance(body[field], str):
                                return self._send_json({"error": f"{field} must be a string"}, status=400)
                            item[field] = body[field]
                    if "agentAnswer" in body and "status" not in body:
                        item["status"] = "answered" if item["agentAnswer"].strip() else "pending"
                    item["updatedAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
                    write_state_json("agent_inbox.json", inbox)
                    return self._send_json({"ok": True, "item": item})
            return self._send_json({"error": "Inbox item not found"}, status=404)

        if path == "/api/inbox":
            user_q = str(body.get("userQuestion", "")).strip()
            if not user_q:
                return self._send_json({"error": "userQuestion is required"}, status=400)
            inbox = read_state_json("agent_inbox.json", {"items": []})
            item_id = clean_id(body.get("id"))
            # Idempotent creation if client retries the same UUID
            for existing in inbox.get("items", []):
                if existing.get("id") == item_id:
                    return self._send_json({"ok": True, "item": existing}, status=200)
            item = {
                "id": item_id,
                "createdAt": str(body.get("createdAt") or time.strftime("%Y-%m-%d %H:%M:%S")),
                "targetType": str(body.get("targetType", "general")),
                "targetId": str(body.get("targetId", "")),
                "areaId": str(body.get("areaId", "")),
                "subId": str(body.get("subId", "")),
                "contextTitle": str(body.get("contextTitle", "")),
                "contextSnippet": str(body.get("contextSnippet", "")),
                "promptKind": str(body.get("promptKind", "custom")),
                "userQuestion": user_q,
                "status": "pending",
                "agentAnswer": "",
                "updatedAt": None,
            }
            inbox.setdefault("items", []).insert(0, item)
            write_state_json("agent_inbox.json", inbox)
            return self._send_json({"ok": True, "item": item}, status=201)

        if path == "/api/notes":
            notes = {**EMPTY_NOTES, **read_state_json("user_notes.json", EMPTY_NOTES)}
            action = body.get("action", "set_note")
            if action == "set_note":
                bucket = body.get("bucket")
                key = str(body.get("key", ""))
                text = body.get("text", "")
                if bucket not in NOTE_BUCKETS or not key or not isinstance(text, str):
                    return self._send_json({"error": "Valid bucket, key, and string text required"}, status=400)
                notes.setdefault(bucket, {})
                if text.strip():
                    notes[bucket][key] = {"text": text.strip(), "updatedAt": time.strftime("%Y-%m-%d %H:%M:%S")}
                else:
                    notes[bucket].pop(key, None)
            elif action == "add_custom_word":
                raw = body.get("word")
                if not isinstance(raw, dict) or not isinstance(raw.get("cyr"), str) or not raw["cyr"].strip():
                    return self._send_json({"error": "word object with non-empty cyr string required"}, status=400)
                entry_id = clean_id(raw.get("id"))
                entry = {
                    "id": entry_id,
                    "cyr": raw["cyr"].strip(),
                    "lat": str(raw.get("lat", "")).strip(),
                    "ru": str(raw.get("ru", "")).strip(),
                    "cat": str(raw.get("cat", "nouns")).strip() or "nouns",
                    "ex": str(raw.get("ex", "")).strip(),
                    "etym": str(raw.get("etym", "")).strip(),
                    "areaId": str(raw.get("areaId", "")).strip(),
                    "subId": str(raw.get("subId", "")).strip(),
                    "global": bool(raw.get("global", not (raw.get("areaId") or raw.get("subId")))),
                    "createdAt": str(raw.get("createdAt") or time.strftime("%Y-%m-%d %H:%M:%S")),
                }
                lst = notes.setdefault("customWords", [])
                if not any(str(x.get("id")) == entry_id for x in lst):
                    lst.insert(0, entry)
            elif action == "add_custom_term":
                raw = body.get("term")
                if not isinstance(raw, dict) or not isinstance(raw.get("cyr"), str) or not raw["cyr"].strip():
                    return self._send_json({"error": "term object with non-empty cyr string required"}, status=400)
                entry_id = clean_id(raw.get("id"))
                areas = sanitize_str_list(raw.get("areas"))
                subs = sanitize_str_list(raw.get("subcategories"))
                examples = sanitize_str_list(raw.get("examples"))
                entry = {
                    "id": entry_id,
                    "cyr": raw["cyr"].strip(),
                    "lat": str(raw.get("lat", "")).strip(),
                    "ru": str(raw.get("ru", "")).strip(),
                    "meaning": str(raw.get("meaning", "")).strip(),
                    "rule": str(raw.get("rule", "")).strip(),
                    "trap": str(raw.get("trap", "")).strip(),
                    "etymology": str(raw.get("etymology", "")).strip(),
                    "areas": areas,
                    "subcategories": subs,
                    "examples": examples,
                    "global": bool(raw.get("global", not (areas or subs))),
                    "createdAt": str(raw.get("createdAt") or time.strftime("%Y-%m-%d %H:%M:%S")),
                }
                lst = notes.setdefault("customTerms", [])
                if not any(str(x.get("id")) == entry_id for x in lst):
                    lst.insert(0, entry)
            elif action in ("delete_custom_word", "delete_custom_term"):
                bucket = "customWords" if action == "delete_custom_word" else "customTerms"
                entry_id = str(body.get("id", ""))
                notes[bucket] = [x for x in notes.get(bucket, []) if str(x.get("id")) != entry_id]
            else:
                return self._send_json({"error": f"Unknown action: {action}"}, status=400)
            write_state_json("user_notes.json", notes)
            return self._send_json({"ok": True, "notes": notes})

        if path == "/api/progress":
            prog = {**EMPTY_PROGRESS, **read_state_json("progress.json", EMPTY_PROGRESS)}
            if "answered" in body:
                if not isinstance(body["answered"], dict):
                    return self._send_json({"error": "answered must be an object"}, status=400)
                prog["answered"] = merge_progress_map(prog.get("answered"), body["answered"])
            if "marked" in body:
                if not isinstance(body["marked"], dict):
                    return self._send_json({"error": "marked must be an object"}, status=400)
                prog["marked"] = merge_progress_map(prog.get("marked"), body["marked"])
            if "completedSubareas" in body:
                if not isinstance(body["completedSubareas"], list):
                    return self._send_json({"error": "completedSubareas must be a list"}, status=400)
                prog["completedSubareas"] = sanitize_str_list(body["completedSubareas"])
            write_state_json("progress.json", prog)
            return self._send_json({"ok": True, "progress": prog})

        return self._send_json({"error": "Unknown endpoint"}, status=404)

    def do_DELETE(self):
        if not self._origin_ok():
            return self._send_json({"error": "Cross-origin or invalid-host write refused"}, status=403)
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/inbox/"):
            item_id = urllib.parse.unquote(parsed.path[len("/api/inbox/"):])
            with WRITE_LOCK:
                inbox = read_state_json("agent_inbox.json", {"items": []})
                inbox["items"] = [x for x in inbox.get("items", []) if x.get("id") != item_id]
                write_state_json("agent_inbox.json", inbox)
            return self._send_json({"ok": True})
        return self._send_json({"error": "Unknown endpoint"}, status=404)


class StudyServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    ensure_state_dir()
    with StudyServer(("127.0.0.1", PORT), StudyHandler) as httpd:
        print(f"Serbian Driving Exam Study Server running at http://127.0.0.1:{PORT}/")
        print(f"Personal study state saved in: {STATE_DIR} (git-ignored)")
        print("Press Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


if __name__ == "__main__":
    main()
