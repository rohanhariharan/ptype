# getrohan

A wall panel for the 4-inch Waveshare board.

**Idle** it shows the time, the date, a stopwatch that counts since power-on and
never pauses, the last answer that was given, and where to find it on the
network. **When someone presses the call button**, it rings, shows three answers
on its touchscreen, and sends the chosen one back to the page.

```
  8:41            <- clock (NTP)
  Tue Dec 1       <- date

  00:14:32        <- uptime stopwatch, monotonic, survives any UI change
  uptime

  I'm coming · 8:39
  getrohan.local · SiyaRo · 10.0.0.120
```

## The page

`http://getrohan.local` (or `http://<board-ip>`) is one big red 3D button.

- Press it → `POST /ring` → the board plays a doorbell and shows **Give me 10!**,
  **I'm coming**, **Wait**.
- Tap one → the board chimes, the page polls `GET /state`, shows
  *"Rohan: I'm coming"* and plays a chime.

Endpoints:

| | |
| --- | --- |
| `GET /` | the page |
| `POST /ring` | ring the board |
| `GET /state` | `{"state","answer","seq"}` — `seq` increments per answer |

mDNS host name is **getrohan**; the page lives on port 80.

## Build and flash

```sh
. ~/esp/esp-idf/export.sh
cd sister
idf.py set-target esp32s3
idf.py build
idf.py -p /dev/tty.usbmodem* flash
```

Wi-Fi comes from `main/secrets.h` (gitignored) or NVS, with a `box-setup` AP as
fallback.

## Notes

- The uptime stopwatch is driven by `esp_timer_get_time()`, not the wall clock,
  so NTP jumps and UI changes cannot reset or stall it.
- Time is set over SNTP **after** Wi-Fi connects; calling `esp_sntp_init()`
  earlier asserts (`tcpip_callback: Invalid mbox`) because lwIP is not up yet.
  `setenv("TZ", …)` is safe at any point.
- Sounds are synthesised (`audio_play_notes`): a two-note doorbell and a
  three-note chime, at max volume.
- The earlier voice build (face + bubble + local whisper/Ollama server) is in
  git history and `server/` still exists, but it is no longer used by the board.
