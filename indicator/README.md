# OpenCode indicator

A 4-inch desk display that tells you what OpenCode is doing: **working**,
**needs you**, **idle**, or **error**. Inter for the type, one word filling the
screen, a pulse that means "still going".

```
        Repurposing the old ESP box

                 ⌂            <- icon, changes with the action
              working
               12m 04s
```

## How it works

The OpenCode desktop server listens on `127.0.0.1` only, so the board cannot ask
it directly. A small Python bridge on the Mac reads OpenCode's local session
database, works out the state, and POSTs it to the display over your network.

State is derived from the session rows, not the UI:

| Signal | Meaning |
| --- | --- |
| `time_busy > time_idle` | a turn is running |
| newest tool part status `pending` | blocked on an approval — **needs you** |
| `idle` message with `outcome = failed/interrupted` | **error** |
| otherwise | **idle** |

Icons are Font Awesome solid, one glyph per action:

| | |
| --- | --- |
| `?` | a question is waiting for you, or an approval |
| hard hat | working, action unknown |
| terminal | running a shell command |
| book / search | reading, or grepping |
| pen | writing or editing a file |
| globe | fetching from the web |
| list | updating the todo list |
| brain | delegating to a subagent |
| moon | idle |
| warning | the last turn failed |
| plug | the display has not heard from the bridge |

## Board

Firmware in `main/`, ESP-IDF, same Waveshare ESP32-S3-Touch-LCD-4B as the frame.

- Joins Wi-Fi from NVS (or `main/secrets.h`, gitignored, or first-boot `box-setup` AP).
- Answers at **http://box.local**.
- `POST /api/agent` with `{"state","title","elapsed_s"}`.
- `GET /api/agent` returns the last state; `GET /` shows it as JSON in the browser.
- If nothing arrives for 12 s it shows **offline**.

Type is Inter Display: Regular 26 for the title and clock, SemiBold 72 for the
state word. Fonts are generated with `lv_font_conv` and **must** keep
`--no-compress`; compressed glyphs render as noise on this LVGL build.

## Answering from the box

When a question form is open, the panel shows the question and its choices:

- **tap BOOT** — move the highlight
- **hold BOOT** — send that answer

The bridge fetches the open form from OpenCode's HTTP API, pushes it to the
display, and listens on `0.0.0.0:8787` for the answer. Confirming posts back to
`/api/session/{id}/form/{formID}/reply` with `{"answer": {"q0": "<value>"}}`, so
the tool resolves exactly as if it had been answered in the app.

API notes: the desktop server listens on loopback only, so the port is read from
`lsof`; auth is HTTP Basic with user **opencode** and the password in
`~/.config/opencode/service.json`; `GET /openapi.json` documents the surface.

## Bridge

```sh
python3 bridge/status.py --once            # one-shot, prints JSON
python3 bridge/status.py --host box.local  # every 2 s
```

Install it as a login agent (start now, restart on crash, survive reboots):

```sh
cp bridge/com.rohan.opencode-indicator.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.rohan.opencode-indicator.plist
```

Logs: `/tmp/opencode-indicator.log`, `/tmp/opencode-indicator.err`.

Stop it:

```sh
launchctl bootout gui/$(id -u)/com.rohan.opencode-indicator
```

Tuning: `--interval`, `--window-hours`, `--db` for a non-default OpenCode data
directory.

## Flashing the photo frame back

`../frame` is untouched; `cd ../frame && idf.py -p /dev/tty.usbmodem* flash`.
Both projects keep their Wi-Fi credentials in NVS, so neither needs the setup
AP again.

## Notes

- Read-only SQLite (`mode=ro`); the bridge never writes to OpenCode's database.
- The board shows **offline** if the Mac sleeps or the bridge dies, which is the
  failure you actually want to see.
- `LWIP_MAX_SOCKETS=16` in `sdkconfig.defaults`; httpd refuses to start with
  `max_open_sockets=8` unless that is raised.
