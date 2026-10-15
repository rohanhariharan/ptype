#!/usr/bin/env node
/**
 * ptype serial-bridge — a duplex link to the device over the CH343
 * "USB TO UART" port.
 *
 *   host -> device:  PROJECTS <json>\n   (or PING, just to keep the link alive)
 *   device -> host:  INFO <json>\n       (the device's runtime state)
 *
 * No networking, no IP, no driver — just a wire carrying the payload both ways.
 *
 * Usage:
 *   node server/serial-bridge.mjs                    # auto-detect the CH343 port
 *   node server/serial-bridge.mjs --port /dev/cu.usbmodem5B910717901
 *   node server/serial-bridge.mjs --verbose          # also echo the device logs
 */
import { openSync, writeSync, readSync, readdirSync, closeSync, constants as C } from "node:fs";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const arg = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const verbose = args.includes("--verbose");

const box = arg("--box", process.env.PTYPE_BOX || "http://localhost:8787").replace(/\/$/, "");
const key = arg("--key", process.env.PTYPE_KEY || "dev-demo");
const everyMs = Number(arg("--interval", "2000"));

function detectPort() {
  const explicit = arg("--port", null);
  if (explicit) return explicit;
  let found = [];
  try {
    found = readdirSync("/dev").filter((f) => f.startsWith("cu.usbmodem"));
  } catch {}
  // The CH343 "USB TO UART" port has a long numeric suffix (e.g. usbmodem5B910717901);
  // the S3 native USJ is the short one (usbmodem101). Prefer the CH343.
  const ch343 = found.find((f) => /\d{6,}/.test(f)) || found.find((f) => !/usbmodem\d{3}$/.test(f));
  return ch343 ? "/dev/" + ch343 : found[0] ? "/dev/" + found[0] : null;
}

const port = detectPort();
if (!port) {
  console.error("no serial port found (looked for /dev/cu.usbmodem*). Pass --port.");
  process.exit(1);
}
try {
  execFileSync("stty", ["-f", port, "raw", "-echo"]);
  execFileSync("stty", ["-f", port, "115200"]);
} catch {}

const fd = openSync(port, C.O_RDWR | C.O_NONBLOCK);
console.log(`ptype serial-bridge   ${port}  <->  ${box}  (key ${key}, every ${everyMs}ms)`);

let last = "";
async function push() {
  try {
    const r = await fetch(`${box}/api/device/${key}/projects`);
    if (!r.ok) throw new Error(`box ${r.status}`);
    const json = (await r.text()).replace(/\s+/g, ""); // single line
    if (json !== last) {
      writeSync(fd, "PROJECTS " + json + "\n");
      console.log(`-> pushed ${json.length} B`);
      last = json;
    } else {
      writeSync(fd, "PING\n"); // keep the device's "connected" window fresh
    }
  } catch (e) {
    if (e.code !== "EAGAIN") console.error("push:", e.message);
  }
}
setInterval(push, everyMs);
push();

// Read the device's frames + logs. INFO lines are the duplex reply; the rest is
// the device's log output on the same wire (shown with --verbose).
let acc = "";
function drain() {
  const b = Buffer.alloc(4096);
  let n = 0;
  try {
    n = readSync(fd, b, 0, b.length, null);
  } catch {
    return;
  }
  if (n <= 0) return;
  acc += b.subarray(0, n).toString();
  let i;
  while ((i = acc.indexOf("\n")) >= 0) {
    const line = acc.slice(0, i).replace(/\r$/, "");
    acc = acc.slice(i + 1);
    if (line.startsWith("INFO ")) {
      try {
        const d = JSON.parse(line.slice(5));
        console.log(
          `<- device  ${d.projects} projects · ${d.done}/${d.tasks} tasks · ` +
            `wifi ${d.wifi} ${d.ip} · online ${d.online} · heap ${Math.round(d.heap / 1024)}K · up ${d.up}s`,
        );
      } catch {
        console.log("<- device INFO", line.slice(5, 100));
      }
    } else if (verbose && line.trim()) {
      console.log("  dev| " + line);
    }
  }
}
setInterval(drain, 150);

process.on("SIGINT", () => {
  try {
    closeSync(fd);
  } catch {}
  process.exit(0);
});
