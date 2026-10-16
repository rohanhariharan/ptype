#!/usr/bin/env python3
"""
ptype BLE bridge — the device is a BLE peripheral ("ptype", Nordic UART Service).
This connects as a central, pushes the box's projects, and prints the device's
INFO frames. The Bluetooth twin of serial-bridge.mjs.

  pip install bleak
  python server/ble-bridge.py --box http://localhost:8787

  host -> device:  write "PROJECTS <json>"  (RX char 6e400002-…)
  device -> host:  notify "INFO <json>"     (TX char 6e400003-…)
"""
import argparse
import asyncio
import json
import urllib.request

from bleak import BleakClient, BleakScanner

RX = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"  # write  (host → device)
TX = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"  # notify (device → host)


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--box", default="http://localhost:8787")
    ap.add_argument("--key", default="dev-demo")
    ap.add_argument("--interval", type=float, default=2.0)
    a = ap.parse_args()
    box = a.box.rstrip("/")

    print("scanning for 'ptype'…")
    dev = await BleakScanner.find_device_by_name("ptype", timeout=20)
    if not dev:
        print("ptype not found (is the device powered and Bluetooth permitted?)")
        return
    print("found:", dev.name)

    async with BleakClient(dev) as c:
        print("connected over BLE")

        def on_notify(_handle, data: bytearray) -> None:
            print("<- device", data.decode(errors="ignore").strip())

        await c.start_notify(TX, on_notify)
        last = ""
        while True:
            try:
                with urllib.request.urlopen(f"{box}/api/device/{a.key}/projects", timeout=3) as r:
                    payload = json.dumps(json.load(r), separators=(",", ":"))
            except Exception as e:  # box down -- keep the link alive
                print("box:", e)
                await asyncio.sleep(a.interval)
                continue
            if payload != last:
                # Chunk to fit one ATT write (write-without-response); the
                # device reassembles until the trailing newline.
                data = ("PROJECTS " + payload + "\n").encode()
                for i in range(0, len(data), 180):
                    await c.write_gatt_char(RX, data[i : i + 180], response=False)
                print("-> pushed", len(payload), "B")
                last = payload
            await asyncio.sleep(a.interval)


if __name__ == "__main__":
    asyncio.run(main())
