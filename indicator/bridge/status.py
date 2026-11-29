#!/usr/bin/env python3
"""
Bridge OpenCode's session state to the 4" indicator at box.local.

OpenCode's desktop server listens on 127.0.0.1 only, so the board cannot ask it
directly. This script reads the local session database instead (no API token
needed), works out whether any session is busy, blocked on an approval, or idle,
and POSTs the result to the display every couple of seconds.

    python3 status.py --host box.local
    python3 status.py --once          # print the state and exit
"""

import argparse
import json
import os
import socket
import sqlite3
import sys
import time
import urllib.error
import urllib.request

DEFAULT_DB = os.path.expanduser("~/.local/share/opencode/opencode.db")

# Tool states that mean the agent is stopped, waiting for a human.
PENDING_STATES = {"pending", "awaiting_permission", "awaiting-approval", "permission"}
# Tools that only finish when a person replies. OpenCode records the question
# tool as "running" for as long as it is waiting for an answer.
ASK_TOOLS = {"question", "ask"}

# What the tool looks like on the panel.
TOOL_ICONS = {
    "shell": "terminal", "bash": "terminal", "exec": "terminal", "terminal": "terminal",
    "read": "book", "view": "book", "cat": "book",
    "write": "pen", "edit": "pen", "apply_patch": "pen", "multiedit": "pen", "patch": "pen",
    "grep": "search", "glob": "search", "search": "search", "find": "search",
    "webfetch": "globe", "web": "globe", "fetch": "globe", "browser": "globe",
    "todowrite": "list", "todoread": "list", "todo": "list",
    "task": "brain", "plan": "brain",
}


def read_state(db_path, window_ms):
    """Return (state, title, elapsed_s) for the most relevant session."""
    now = int(time.time() * 1000)
    try:
        con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=0.4)
        con.row_factory = sqlite3.Row
        rows = con.execute(
            """
            select id, title, directory, time_busy, time_idle, idle_outcome, time_updated
            from session_v2
            where time_archived is null and time_updated > ?
            order by time_updated desc
            limit 12
            """,
            (now - window_ms,),
        ).fetchall()

        busy = []
        for r in rows:
            if (r["time_busy"] or 0) > (r["time_idle"] or 0):
                busy.append(r)

        # Busy sessions, newest first. A pending tool means it wants approval.
        for r in busy:
            part = con.execute(
                """
                select json_extract(data, '$.name')   as name,
                       json_extract(data, '$.state.status') as status
                from session_part
                where session_id = ? and type = 'tool'
                order by time_updated desc limit 1
                """,
                (r["id"],),
            ).fetchone()
            name   = (part["name"] if part else None) or ""
            status = (part["status"] if part else None) or ""
            asking = name in ASK_TOOLS and status in ("running", "pending")
            if status in PENDING_STATES or asking:
                elapsed = (now - (r["time_busy"] or now)) // 1000
                return "needs", title_of(r), max(0, elapsed), "question"

        if busy:
            r = busy[0]
            part = con.execute(
                """
                select json_extract(data, '$.name') as name
                from session_part
                where session_id = ? and type = 'tool'
                order by time_updated desc limit 1
                """,
                (r["id"],),
            ).fetchone()
            tool = (part["name"] if part else None) or ""
            icon = TOOL_ICONS.get(tool, "hardhat")
            elapsed = (now - (r["time_busy"] or now)) // 1000
            return "working", title_of(r), max(0, elapsed), icon

        if rows:
            r = rows[0]
            outcome = (r["idle_outcome"] or "").lower()
            state = "error" if outcome in ("failed", "interrupted", "error") else "idle"
            icon = "warning" if state == "error" else "moon"
            elapsed = (now - (r["time_idle"] or now)) // 1000
            return state, title_of(r), max(0, elapsed), icon

        return "idle", "", 0, "moon"
    except sqlite3.Error as e:
        return "error", f"db: {e}", 0, "warning"
    finally:
        try:
            con.close()
        except Exception:
            pass


def title_of(row):
    title = (row["title"] or "").strip()
    if title:
        return title
    d = (row["directory"] or "").rstrip("/")
    return os.path.basename(d) if d else ""


def resolve(host):
    """mDNS lookups are slow and occasionally fail; do them once, not per POST."""
    try:
        return socket.getaddrinfo(host, 80, socket.AF_INET)[0][4][0]
    except OSError:
        return host


def post(addr, host, port, payload, timeout=4.0):
    url = f"http://{addr}:{port}/api/agent"
    data = json.dumps(payload).encode()
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json", "Host": host},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="box.local")
    ap.add_argument("--port", type=int, default=80)
    ap.add_argument("--interval", type=float, default=2.0)
    ap.add_argument("--window-hours", type=float, default=12.0)
    ap.add_argument("--db", default=DEFAULT_DB)
    ap.add_argument("--once", action="store_true", help="print state once and exit")
    args = ap.parse_args()

    if not os.path.exists(args.db):
        sys.exit(f"no database at {args.db}")

    window_ms = int(args.window_hours * 3600 * 1000)
    last = None
    warned = 0.0
    addr = resolve(args.host)
    if addr != args.host:
        print(f"display at {args.host} -> {addr}", flush=True)

    if args.once:
        state, title, elapsed, icon = read_state(args.db, window_ms)
        print(json.dumps({"state": state, "title": title, "elapsed_s": elapsed, "icon": icon}))
        return

    while True:
        state, title, elapsed, icon = read_state(args.db, window_ms)
        payload = {"state": state, "title": title, "elapsed_s": elapsed, "icon": icon}

        try:
            post(addr, args.host, args.port, payload)
            if last != state:
                print(f"{time.strftime('%H:%M:%S')}  {state:<8} {title}", flush=True)
                last = state
        except (urllib.error.URLError, OSError) as e:
            now = time.time()
            if now - warned > 120:
                print(f"{time.strftime('%H:%M:%S')}  display unreachable ({e})", flush=True)
                warned = now
            addr = resolve(args.host)      # the address may have changed

        time.sleep(args.interval)


if __name__ == "__main__":
    main()
