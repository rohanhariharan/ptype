#!/usr/bin/env python3
"""
Bridge OpenCode's session state to the 4" indicator at box.local.

Reads the local session database (no API token needed for state) and, when a
question form is open, fetches it from the local HTTP API, pushes the text and
choices to the display, then serves the answer the display sends back.

    python3 status.py --host box.local
    python3 status.py --once
"""

import argparse
import base64
import json
import os
import socket
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DEFAULT_DB = os.path.expanduser("~/.local/share/opencode/opencode.db")
SERVICE = os.path.expanduser("~/.config/opencode/service.json")

PENDING_STATES = {"pending", "awaiting_permission", "awaiting-approval", "permission"}
ASK_TOOLS = {"question", "ask"}

TOOL_ICONS = {
    "shell": "terminal", "bash": "terminal", "exec": "terminal", "terminal": "terminal",
    "read": "book", "view": "book", "cat": "book",
    "write": "pen", "edit": "pen", "apply_patch": "pen", "multiedit": "pen", "patch": "pen",
    "grep": "search", "glob": "search", "search": "search", "find": "search",
    "webfetch": "globe", "web": "globe", "fetch": "globe", "browser": "globe",
    "todowrite": "list", "todoread": "list", "todo": "list",
    "task": "brain", "plan": "brain",
}


# ---------------------------------------------------------------- OpenCode API

def api_base():
    try:
        with open(SERVICE) as f:
            route = json.load(f).get("remote", {}).get("route")
        # The service port is in the process list, not the file; discover it.
        import subprocess
        out = subprocess.run(
            ["lsof", "-nP", "-iTCP", "-sTCP:LISTEN"],
            capture_output=True, text=True, timeout=2).stdout
        for line in out.splitlines():
            if "opencode" in line and "127.0.0.1:" in line:
                return "http://127.0.0.1:" + line.split("127.0.0.1:")[1].split()[0]
    except Exception:
        pass
    return None


def api_headers():
    with open(SERVICE) as f:
        pw = json.load(f)["password"]
    tok = base64.b64encode(f"opencode:{pw}".encode()).decode()
    return {"Authorization": f"Basic {tok}"}


def api_get(path):
    base = api_base()
    if not base:
        return None
    req = urllib.request.Request(base + path, headers=api_headers())
    with urllib.request.urlopen(req, timeout=4) as r:
        return json.loads(r.read())


def api_post(path, payload):
    base = api_base()
    if not base:
        return None
    req = urllib.request.Request(
        base + path,
        data=json.dumps(payload).encode(),
        headers={**api_headers(), "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=6) as r:
        return r.status


# ------------------------------------------------------------------- DB state

def read_state(db_path, window_ms):
    now = int(time.time() * 1000)
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=0.4)
    con.row_factory = sqlite3.Row
    try:
        rows = con.execute(
            """
            select id, title, directory, time_busy, time_idle, idle_outcome, time_updated
            from session_v2
            where time_archived is null and time_updated > ?
            order by time_updated desc limit 12
            """,
            (now - window_ms,),
        ).fetchall()

        busy = [r for r in rows if (r["time_busy"] or 0) > (r["time_idle"] or 0)]

        for r in busy:
            part = con.execute(
                """
                select json_extract(data, '$.name') as name,
                       json_extract(data, '$.state.status') as status
                from session_part
                where session_id = ? and type = 'tool'
                order by time_updated desc limit 1
                """,
                (r["id"],),
            ).fetchone()
            name = (part["name"] if part else None) or ""
            status = (part["status"] if part else None) or ""
            asking = name in ASK_TOOLS and status in ("running", "pending")
            if status in PENDING_STATES or asking:
                elapsed = (now - (r["time_busy"] or now)) // 1000
                return "needs", title_of(r), max(0, elapsed), "question", r["id"]

        if busy:
            r = busy[0]
            part = con.execute(
                """
                select json_extract(data, '$.name') as name,
                       json_extract(data, '$.state.status') as status
                from session_part
                where session_id = ? and type = 'tool'
                order by time_updated desc limit 1
                """,
                (r["id"],),
            ).fetchone()
            name = (part["name"] if part else None) or ""
            status = (part["status"] if part else None) or ""
            icon = TOOL_ICONS.get(name, "hardhat")
            if status in PENDING_STATES:
                icon = "question"
            elapsed = (now - (r["time_busy"] or now)) // 1000
            return "working", title_of(r), max(0, elapsed), icon, r["id"]

        if rows:
            r = rows[0]
            outcome = (r["idle_outcome"] or "").lower()
            state = "error" if outcome in ("failed", "interrupted", "error") else "idle"
            icon = "warning" if state == "error" else "moon"
            elapsed = (now - (r["time_idle"] or now)) // 1000
            return state, title_of(r), max(0, elapsed), icon, r["id"]

        return "idle", "", 0, "moon", None
    finally:
        con.close()


def title_of(row):
    title = (row["title"] or "").strip()
    if title:
        return title
    d = (row["directory"] or "").rstrip("/")
    return os.path.basename(d) if d else ""


# -------------------------------------------------------------------- forms

def latest_question_text(db_path, session_id):
    """The literal question lives in the tool call input, not the form title."""
    try:
        con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=0.4)
        con.row_factory = sqlite3.Row
        row = con.execute(
            """
            select json_extract(data, '$.state.input') as input
            from session_part
            where session_id = ? and type = 'tool'
              and json_extract(data, '$.name') = 'question'
            order by time_updated desc limit 1
            """,
            (session_id,),
        ).fetchone()
        con.close()
        if not row or not row["input"]:
            return ""
        inp = json.loads(row["input"])
        qs = inp.get("questions") or []
        if qs:
            return qs[0].get("question") or qs[0].get("header") or ""
        return inp.get("question", "")
    except (sqlite3.Error, ValueError, TypeError):
        return ""


def fetch_form(session_id):
    """Return (form_id, question, field_key, options) for the open question."""
    try:
        data = api_get(f"/api/session/{session_id}/form")
    except (urllib.error.URLError, OSError, ValueError):
        return None
    if not data or not data.get("data"):
        return None

    form = data["data"][0]
    field = None
    for f in form.get("fields", []):
        if f.get("options"):
            field = f
            break
    if not field:
        return None

    options = [{"label": o.get("label", o.get("value", "")),
                "value": o.get("value", o.get("label", ""))}
               for o in field.get("options", [])]
    return {
        "form_id": form["id"],
        "question": field.get("title") or form.get("title", ""),
        "field": field.get("key", ""),
        "type": field.get("type", "string"),
        "options": options[:6],
    }


# -------------------------------------------------------------------- display

def board_post(host_ip, host_name, port, path, payload, timeout=4.0):
    url = f"http://{host_ip}:{port}{path}"
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", "Host": host_name},
        method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status


def local_ip_towards(addr):
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect((addr, 80))
        return s.getsockname()[0]
    finally:
        s.close()


# --------------------------------------------------------------- answer server

class AnswerHandler(BaseHTTPRequestHandler):
    bridge = None

    def log_message(self, *a):
        pass

    def do_POST(self):
        if self.path.split("?")[0] != "/answer":
            self.send_response(404); self.end_headers(); return
        n = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(n) if n else b"{}"
        try:
            data = json.loads(raw or b"{}")
            ok = self.bridge.submit(data)
        except Exception as e:
            print(f"answer failed: {e}", flush=True)
            ok = False
        self.send_response(200 if ok else 500)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"ok":true}' if ok else b'{"ok":false}')


class Bridge:
    def __init__(self, args):
        self.args = args
        self.addr = resolve(args.host)
        self.sent_form = None
        self.last_state = None
        self.pending = {}

    # called from the HTTP thread
    def submit(self, data):
        form_id = data.get("form_id")
        session_id = data.get("session_id")
        key = data.get("field")
        value = data.get("value")
        multi = data.get("multi", False)
        if not (form_id and session_id and key):
            return False
        answer = {key: ([value] if multi else value)}
        try:
            status = api_post(f"/api/session/{session_id}/form/{form_id}/reply",
                              {"answer": answer})
            print(f"{time.strftime('%H:%M:%S')}  answered '{value}' -> {status}", flush=True)
            self.sent_form = None
            return True
        except urllib.error.HTTPError as e:
            body = e.read().decode(errors="replace")[:120]
            print(f"{time.strftime('%H:%M:%S')}  answer rejected {e.code}: {body}", flush=True)
            return False

    def step(self):
        state, title, elapsed, icon, session_id = read_state(
            self.args.db, int(self.args.window_hours * 3600 * 1000))

        if state == "needs" and session_id:
            form = fetch_form(session_id)
            if form:
                literal = latest_question_text(self.args.db, session_id)
                if literal:
                    form["question"] = literal
                if form["form_id"] != self.sent_form:
                    print(f"{time.strftime('%H:%M:%S')}  question: {form['question']}", flush=True)
                    print(json.dumps(form)[:400], flush=True)
                payload = {
                    "state": "needs",
                    "title": title,
                    "question": form["question"],
                    "options": form["options"],
                    "form_id": form["form_id"],
                    "field": form["field"],
                    "session_id": session_id,
                    "multi": form["type"] == "multiselect",
                    "cb": f"http://{self.args.callback_ip}:{self.args.answer_port}/answer",
                }
                board_post(self.addr, self.args.host, self.args.port, "/api/question", payload)
                self.sent_form = form["form_id"]
                self.last_state = "needs"
                return

        payload = {"state": state, "title": title, "elapsed_s": elapsed, "icon": icon}
        board_post(self.addr, self.args.host, self.args.port, "/api/agent", payload)
        if self.last_state != state:
            print(f"{time.strftime('%H:%M:%S')}  {state:<8} {title}", flush=True)
            self.last_state = state


def resolve(host):
    try:
        return socket.getaddrinfo(host, 80, socket.AF_INET)[0][4][0]
    except OSError:
        return host


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="box.local")
    ap.add_argument("--port", type=int, default=80)
    ap.add_argument("--interval", type=float, default=2.0)
    ap.add_argument("--window-hours", type=float, default=12.0)
    ap.add_argument("--db", default=DEFAULT_DB)
    ap.add_argument("--answer-port", type=int, default=8787)
    ap.add_argument("--callback-ip", default=None)
    ap.add_argument("--once", action="store_true")
    args = ap.parse_args()

    if not os.path.exists(args.db):
        sys.exit(f"no database at {args.db}")

    if args.once:
        state, title, elapsed, icon, sid = read_state(args.db, int(args.window_hours * 3600 * 1000))
        print(json.dumps({"state": state, "title": title, "elapsed_s": elapsed, "icon": icon}))
        return

    addr = resolve(args.host)
    args.callback_ip = args.callback_ip or local_ip_towards(addr)
    print(f"display {args.host} -> {addr}, answers via {args.callback_ip}:{args.answer_port}",
          flush=True)

    bridge = Bridge(args)
    AnswerHandler.bridge = bridge
    srv = ThreadingHTTPServer(("0.0.0.0", args.answer_port), AnswerHandler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    warned = 0.0
    while True:
        try:
            bridge.step()
        except (urllib.error.URLError, OSError, sqlite3.Error) as e:
            now = time.time()
            if now - warned > 120:
                print(f"{time.strftime('%H:%M:%S')}  display unreachable ({e})", flush=True)
                warned = now
            bridge.addr = resolve(args.host)
        time.sleep(args.interval)


if __name__ == "__main__":
    main()
