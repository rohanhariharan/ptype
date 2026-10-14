#!/usr/bin/env node
/**
 * ptype USB bridge — pushes the project payload to the device over USB.
 *
 * Runs on the computer the ptype device is plugged into. It polls the box and
 * writes one framed line to the device's native-USB serial port:
 *
 *   PROJECTS <json>\n
 *
 * The device reads that line and swaps its ledger in. RX-only on the device
 * side — it never has to transmit, which is what made the network approaches
 * painful. No IP, no DHCP, no NIC: just the payload over the wire.
 *
 * Usage:
 *   node server/usb-bridge.mjs                     # auto-detect port, box on :8787
 *   node server/usb-bridge.mjs --port /dev/cu.usbmodem1101
 *   node server/usb-bridge.mjs --box http://10.0.0.224:8787 --key dev-demo
 */
import { openSync, writeSync, readdirSync, closeSync, constants as C } from "node:fs";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};

const box = arg("--box", process.env.PTYPE_BOX || "http://localhost:8787").replace(/\/$/, "");
const key = arg("--key", process.env.PTYPE_KEY || "dev-demo");
const everyMs = Number(arg("--interval", "3000"));

function detectPort() {
  const explicit = arg("--port", null);
  if (explicit) return explicit;
  try {
    const found = readdirSync("/dev").filter((f) => f.startsWith("cu.usbmodem"));
    if (found.length) return "/dev/" + found[0];
  } catch {}
  return null;
}

const port = detectPort();
if (!port) {
  console.error("no USB serial port found (looked for /dev/cu.usbmodem*). Pass --port.");
  process.exit(1);
}

try {
  execFileSync("stty", ["-f", port, "raw", "-echo"]);
  execFileSync("stty", ["-f", port, "115200"]);
} catch {}

const fd = openSync(port, C.O_RDWR | C.O_NONBLOCK);
console.log(`ptype usb-bridge   ${port}  ←  ${box}  (key ${key}, every ${everyMs}ms)`);

let last = "";
async function push() {
  try {
    const r = await fetch(`${box}/api/device/${key}/projects`);
    if (!r.ok) throw new Error(`box ${r.status}`);
    const json = (await r.text()).replace(/\s+/g, ""); // single line
    writeSync(fd, "PROJECTS " + json + "\n");
    if (json !== last) {
      console.log(`→ pushed ${json.length} B`);
      last = json;
    }
  } catch (e) {
    // Device likely unplugged; keep trying.
    if (e.code !== "EAGAIN") console.error("push failed:", e.message);
  }
}

setInterval(push, everyMs);
push();

process.on("SIGINT", () => {
  try { closeSync(fd); } catch {}
  process.exit(0);
});
