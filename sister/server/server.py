#!/usr/bin/env python3
"""
Sister voice server.

The board streams 48 kHz mono PCM over a WebSocket while the button is held.
This turns it into text with whisper.cpp (sending partials as it goes), asks
Ollama for a reply, speaks it with the Mac's own voice, and streams 48 kHz PCM
back.

    python3 server.py
"""

import asyncio
import json
import os
import subprocess
import tempfile

import aiohttp
from websockets.asyncio.server import serve

HERE = os.path.dirname(os.path.abspath(__file__))

WHISPER = "/opt/homebrew/bin/whisper-cli"
MODEL = os.path.expanduser("~/ptype/models/ggml-base.en.bin")
LLM_URL = "http://127.0.0.1:11434/api/chat"
LLM_MODEL = "llama3.2:3b"
VOICE = "Samantha"
PORT = 8001
RATE = 48000
PARTIAL_EVERY = 1.1          # seconds between partial transcripts
MIN_AUDIO = 0.35             # seconds before asking whisper anything

SYSTEM = (
    "You are Hello, a kind and playful friend for a little girl. "
    "You are talking out loud, so use one or two very short sentences, "
    "with simple words a small child knows. Be warm and curious, ask her "
    "gentle questions, and celebrate what she says. Never mention being an "
    "AI or a computer. Never call her sweetie, honey, dear, or any pet name. "
    "If she asks about anything scary or grown-up, cheerfully change the "
    "subject to something fun."
)


async def run(cmd, stdin=None):
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdin=asyncio.subprocess.PIPE if stdin is not None else None,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
    )
    out, _ = await proc.communicate(stdin)
    return out


async def transcribe(pcm: bytes) -> str:
    """48 kHz mono s16le -> text, via whisper.cpp at 16 kHz."""
    if len(pcm) < RATE * 2 * MIN_AUDIO:
        return ""
    pcm16 = await run(
        ["ffmpeg", "-loglevel", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "1",
         "-i", "pipe:0", "-ar", "16000", "-ac", "1", "-f", "wav", "pipe:1"],
        stdin=pcm,
    )
    if not pcm16:
        return ""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        f.write(pcm16)
        path = f.name
    try:
        out = await run([WHISPER, "-m", MODEL, "-f", path, "-nt", "-np", "-l", "en"])
        text = out.decode("utf-8", "replace").strip().replace("\n", " ")
        return " ".join(text.split())
    finally:
        os.unlink(path)


async def speak(session: aiohttp.ClientSession, text: str) -> bytes:
    with tempfile.NamedTemporaryFile(suffix=".aiff", delete=False) as f:
        aiff = f.name
    try:
        await run(["say", "-v", VOICE, "-r", "175", "-o", aiff, text])
        pcm = await run(
            ["ffmpeg", "-loglevel", "error", "-i", aiff, "-ar", str(RATE),
             "-ac", "1", "-f", "s16le", "pipe:1"])
        return pcm
    finally:
        os.unlink(aiff)


async def reply(session: aiohttp.ClientSession, text: str) -> str:
    body = {
        "model": LLM_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": text},
        ],
        "stream": False,
        "options": {"temperature": 0.8, "num_predict": 90},
    }
    async with session.post(LLM_URL, json=body) as r:
        data = await r.json()
    return data["message"]["content"].strip()


async def handler(ws):
    peer = ws.remote_address
    print(f"device connected from {peer}", flush=True)
    session = aiohttp.ClientSession()
    recording = False
    audio = bytearray()
    partial_task = None
    stop = False

    async def partial_loop():
        last = ""
        while not stop and recording:
            await asyncio.sleep(PARTIAL_EVERY)
            if not recording:
                break
            snapshot = bytes(audio)
            text = await transcribe(snapshot)
            if text and text != last:
                last = text
                await ws.send(json.dumps({"type": "partial", "text": text}))

    try:
        async for msg in ws:
            if isinstance(msg, bytes):
                if recording:
                    audio += msg
                continue

            try:
                m = json.loads(msg)
            except ValueError:
                continue

            kind = m.get("type")
            if kind == "start":
                audio = bytearray()
                recording = True
                stop = False
                partial_task = asyncio.create_task(partial_loop())
                print("listening", flush=True)
            elif kind == "end":
                recording = False
                stop = True
                if partial_task:
                    await asyncio.wait([partial_task])
                    partial_task = None
                text = await transcribe(bytes(audio))
                await ws.send(json.dumps({"type": "final", "text": text}))
                print(f"heard: {text!r}", flush=True)
                if not text:
                    continue
                answer = await reply(session, text)
                await ws.send(json.dumps({"type": "reply", "text": answer}))
                print(f"reply: {answer!r}", flush=True)
                pcm = await speak(session, answer)
                await ws.send(json.dumps({"type": "audio_start", "rate": RATE}))
                for i in range(0, len(pcm), 8192):
                    await ws.send(pcm[i:i + 8192])
                await ws.send(json.dumps({"type": "audio_end"}))
                print(f"spoke {len(pcm) / 2 / RATE:.1f}s", flush=True)
    except Exception as e:
        print(f"connection error: {e}", flush=True)
    finally:
        stop = True
        recording = False
        await session.close()
        print("device gone", flush=True)


async def main():
    async with serve(handler, "0.0.0.0", PORT, max_size=None, ping_interval=None):
        print(f"sister server on ws://0.0.0.0:{PORT}/  (voice: {VOICE}, model: {LLM_MODEL})",
              flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
