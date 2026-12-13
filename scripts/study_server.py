#!/usr/bin/env python3
"""Zero-dependency local HTTP server for the Serbian Driving Exam study app.

Provides static file serving plus JSON REST endpoints so the browser UI can:
- Load all 14 areas / 1,702 questions, 89 terms, 146 words, user notes, and progress
- Queue contextual clarification requests to the agent (saved in data/agent_inbox.json)
- Save/update personal & agent-enriched notes, custom terms/words (data/user_notes.json)
- Persist study progress across sessions (data/progress.json)
"""

import http.server
import json
import os
import socketserver
import threading
import time
import urllib.parse
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
PORT = int(os.environ.get("STUDY_PORT", "8765"))


def read_json(filename, default=None):
    path = os.path.join(DATA_DIR, filename)
    if not os.path.exists(path):
        return default if default is not None else {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(filename, payload):
    path = os.path.join(DATA_DIR, filename)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


# Requests run in threads (the browser loads assets in parallel), so writes take this lock.
WRITE_LOCK = threading.Lock()
NOTE_BUCKETS = ("terms", "words", "questions", "subareas")
EMPTY_NOTES = {"terms": {}, "words": {}, "questions": {}, "subareas": {}, "customTerms": [], "customWords": []}

_questions_cache = {"mtime": None, "data": None}


def read_all_questions():
    """all_questions.json is 2.7 MB: parse it once and again only when the file changes."""
    path = os.path.join(DATA_DIR, "all_questions.json")
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        return {"areas": []}
    if _questions_cache["mtime"] != mtime:
        _questions_cache["data"] = read_json("all_questions.json", {"areas": []})
        _questions_cache["mtime"] = mtime
    return _questions_cache["data"]


class StudyHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        pass  # Keep console clean

    def end_headers(self):
        # Static files (HTML, CSS, JS) must be revalidated, so edits show up on reload.
        # Question images never change, so the browser may keep them for a day.
        if self.path.startswith("/images/"):
            self.send_header("Cache-Control", "max-age=86400")
        elif not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _origin_ok(self):
        """Writes are accepted only from the app itself, not from other websites."""
        origin = self.headers.get("Origin")
        if not origin:
            return True
        return urllib.parse.urlparse(origin).hostname in ("127.0.0.1", "localhost", "::1")

    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/" or path == "":
            self.path = "/study_app.html"
            return super().do_GET()

        if path == "/api/health":
            return self._send_json({"ok": True, "server": "study_server", "port": PORT})

        if path == "/api/bundle":
            all_q = read_all_questions()
            areas_meta = []
            for a in all_q.get("areas", []):
                areas_meta.append({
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
                })
            return self._send_json({
                "source": all_q.get("source"),
                "areas": areas_meta,
                "glossary": read_json("glossary_all.json", {"terms": []}),
                "vocab": read_json("vocabulary_all.json", {"categories": [], "words": []}),
                "notes": {**EMPTY_NOTES, **read_json("user_notes.json", {})},
                "inbox": read_json("agent_inbox.json", {"items": []}),
                "progress": read_json("progress.json", {"answered": {}, "marked": {}, "completedSubareas": []}),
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
            return self._send_json(read_json("agent_inbox.json", {"items": []}))

        if path == "/api/notes":
            return self._send_json(read_json("user_notes.json", {}))

        if path == "/api/progress":
            return self._send_json(read_json("progress.json", {}))

        return super().do_GET()

    def do_POST(self):
        if not self._origin_ok():
            return self._send_json({"error": "Cross-origin write refused"}, status=403)
        with WRITE_LOCK:
            return self._handle_post()

    def _handle_post(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        try:
            body = self._read_body()
        except Exception as e:
            return self._send_json({"error": f"Invalid JSON: {e}"}, status=400)
        if not isinstance(body, dict):
            return self._send_json({"error": "JSON object expected"}, status=400)

        if path.startswith("/api/inbox/"):
            # Update one queued item, e.g. the agent's answer:
            # POST /api/inbox/<id> {"agentAnswer": "...", "status": "answered"}
            item_id = path.split("/")[-1]
            inbox = read_json("agent_inbox.json", {"items": []})
            for item in inbox.get("items", []):
                if item.get("id") == item_id:
                    for field in ("agentAnswer", "status", "userQuestion"):
                        if field in body:
                            item[field] = body[field]
                    if "agentAnswer" in body and "status" not in body:
                        item["status"] = "answered" if str(body["agentAnswer"]).strip() else "pending"
                    item["updatedAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
                    write_json("agent_inbox.json", inbox)
                    return self._send_json({"ok": True, "item": item})
            return self._send_json({"error": "Inbox item not found"}, status=404)

        if path == "/api/inbox":
            inbox = read_json("agent_inbox.json", {"items": []})
            item = {
                "id": str(uuid.uuid4())[:8],
                "createdAt": time.strftime("%Y-%m-%d %H:%M:%S"),
                "targetType": body.get("targetType", "general"),  # term | word | question | subarea
                "targetId": str(body.get("targetId", "")),
                "areaId": str(body.get("areaId", "")),
                "subId": str(body.get("subId", "")),
                "contextTitle": body.get("contextTitle", ""),
                "contextSnippet": body.get("contextSnippet", ""),
                "promptKind": body.get("promptKind", "custom"),
                "userQuestion": str(body.get("userQuestion", "")).strip(),
                "status": "pending",
                "agentAnswer": "",
                "updatedAt": None,
            }
            if not item["userQuestion"]:
                return self._send_json({"error": "userQuestion is required"}, status=400)
            inbox.setdefault("items", []).insert(0, item)
            write_json("agent_inbox.json", inbox)
            return self._send_json({"ok": True, "item": item}, status=201)

        if path == "/api/notes":
            notes = {**EMPTY_NOTES, **read_json("user_notes.json", {})}
            action = body.get("action", "set_note")
            if action == "set_note":
                bucket = body.get("bucket")  # terms | words | questions | subareas
                key = str(body.get("key", ""))
                text = str(body.get("text", ""))
                if bucket not in NOTE_BUCKETS or not key:
                    return self._send_json({"error": "bucket and key required"}, status=400)
                notes.setdefault(bucket, {})
                if text.strip():
                    notes[bucket][key] = {"text": text.strip(), "updatedAt": time.strftime("%Y-%m-%d %H:%M:%S")}
                else:
                    notes[bucket].pop(key, None)
            elif action == "add_custom_word":
                entry = body.get("word") or {}
                if not entry.get("cyr"):
                    return self._send_json({"error": "word.cyr required"}, status=400)
                entry["id"] = str(uuid.uuid4())[:8]
                entry["createdAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
                notes.setdefault("customWords", []).insert(0, entry)
            elif action == "add_custom_term":
                entry = body.get("term") or {}
                if not entry.get("cyr"):
                    return self._send_json({"error": "term.cyr required"}, status=400)
                entry["id"] = str(uuid.uuid4())[:8]
                entry["createdAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
                notes.setdefault("customTerms", []).insert(0, entry)
            elif action in ("delete_custom_word", "delete_custom_term"):
                bucket = "customWords" if action == "delete_custom_word" else "customTerms"
                entry_id = str(body.get("id", ""))
                notes[bucket] = [x for x in notes.get(bucket, []) if str(x.get("id")) != entry_id]
            else:
                return self._send_json({"error": f"Unknown action: {action}"}, status=400)
            write_json("user_notes.json", notes)
            return self._send_json({"ok": True, "notes": notes})

        if path == "/api/progress":
            prog = read_json("progress.json", {"answered": {}, "marked": {}, "completedSubareas": []})
            if "answered" in body:
                prog["answered"] = body["answered"]
            if "marked" in body:
                prog["marked"] = body["marked"]
            if "completedSubareas" in body:
                prog["completedSubareas"] = body["completedSubareas"]
            write_json("progress.json", prog)
            return self._send_json({"ok": True})

        return self._send_json({"error": "Unknown endpoint"}, status=404)

    def do_DELETE(self):
        if not self._origin_ok():
            return self._send_json({"error": "Cross-origin write refused"}, status=403)
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/inbox/"):
            item_id = parsed.path.split("/")[-1]
            with WRITE_LOCK:
                inbox = read_json("agent_inbox.json", {"items": []})
                inbox["items"] = [x for x in inbox.get("items", []) if x.get("id") != item_id]
                write_json("agent_inbox.json", inbox)
            return self._send_json({"ok": True})
        return self._send_json({"error": "Unknown endpoint"}, status=404)


class StudyServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    with StudyServer(("127.0.0.1", PORT), StudyHandler) as httpd:
        print(f"Serbian Driving Exam Study Server running at http://127.0.0.1:{PORT}/")
        print("Press Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


if __name__ == "__main__":
    main()
