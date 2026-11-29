# Sister

A face on the 4-inch Waveshare board that listens while you hold a button, shows
your words in a speech bubble, and answers out loud in a warm voice. Everything
runs on the Mac; the board is a face, a microphone and a speaker.

```
        ┌────────────────────────┐
        │  Hi sweetie! How's     │   <- bubble: your words, then the reply
        │  your day going?       │
        └──────────┬─────────────┘
                   ▼
              ◉         ◉            <- eyes blink, widen while listening
                   ▬▬▬               <- mouth moves while she talks
```

## How it fits together

- **Board** (`main/`): holds BOOT to talk. Streams 48 kHz mono PCM over a
  WebSocket, shows partial transcripts as they arrive, and plays the reply.
  Volume is set to 100 on every boot.
- **Mac** (`server/server.py`): whisper.cpp transcribes (partials every ~1.1 s),
  Ollama (`llama3.2:3b`) answers with a child-friendly prompt, and macOS `say`
  speaks it. No cloud services.

## Run the server

```sh
python3 server/server.py
```

It listens on `0.0.0.0:8001`. Install it as a login agent so it is always there:

```sh
cp server/com.rohan.sister-voice.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.rohan.sister-voice.plist
```

Logs: `/tmp/sister.log`, `/tmp/sister.err`.

Settings at the top of `server/server.py`: `VOICE`, `LLM_MODEL`, `MODEL`
(whisper), `PARTIAL_EVERY`. The persona is `SYSTEM`.

## Flash the board

```sh
. ~/esp/esp-idf/export.sh
cd sister
idf.py set-target esp32s3
idf.py build
idf.py -p /dev/tty.usbmodem* flash
```

Wi-Fi comes from `main/secrets.h` (gitignored) or NVS, with a `box-setup` AP as
fallback. The server address is `SERVER_URL` in `main/main.c`.

## Notes

- 48 kHz mono on the wire in both directions, so the board never resamples.
- The reply audio is collected in PSRAM (~10 s) and played on its own task.
- The bubble is a rounded rect with a rotated square for the tail; the face is
  plain LVGL objects, no images.
- `secrets.h`, `build/` and `managed_components/` are gitignored.
