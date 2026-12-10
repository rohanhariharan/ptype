#!/usr/bin/env node
/**
 * Build the source archive the site serves: the engine, the app and the root
 * build files, nothing else. Writes web/public/download/proto-engine-<v>.tar.gz
 * and a .sha256 next to it.
 *
 *   node scripts/pack-release.mjs [version]
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const version = process.argv[2] ?? "0.1.0";
const name = `proto-engine-${version}`;

const staging = mkdtempSync(join(tmpdir(), "proto-pack-"));
const target = join(staging, name);
mkdirSync(target, { recursive: true });

const INCLUDE = ["server", "os", "electron-app", "package.json", "package-lock.json", "tsconfig.json", "README.md", "LICENSE"];
const SKIP = new Set(["node_modules", "release", ".data", "dist", ".next", "out"]);

for (const entry of INCLUDE) {
  const from = join(root, entry);
  if (!existsSync(from)) {
    console.warn(`skip missing ${entry}`);
    continue;
  }
  cpSync(from, join(target, entry), {
    recursive: true,
    filter: (src) => !SKIP.has(src.split("/").pop()),
  });
}

const outDir = join(root, "web", "public", "download");
mkdirSync(outDir, { recursive: true });
const archive = join(outDir, `${name}.tar.gz`);
rmSync(archive, { force: true });
execFileSync("tar", ["-czf", archive, "-C", staging, name], { stdio: "inherit" });

const digest = createHash("sha256").update(readFileSync(archive)).digest("hex");
writeFileSync(`${archive}.sha256`, `${digest}  ${name}.tar.gz\n`);

rmSync(staging, { recursive: true, force: true });

const bytes = readFileSync(archive).length;
console.log(`${archive}`);
console.log(`${(bytes / 1024 / 1024).toFixed(1)} MB · sha256 ${digest.slice(0, 16)}…`);
