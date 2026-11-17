/** The engine's own CLI scripts: written on boot, so they are always current. */
import { chmodSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function cliDir(): string {
  return join(homedir(), '.config', 'ptype', 'bin');
}

/** Write one script, make it executable, and link it into ~/bin when that exists. */
export function installCli(name: string, source: string): string {
  const dir = cliDir();
  const bin = join(dir, name);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(bin, source, 'utf8');
    chmodSync(bin, 0o755);
  } catch {
    return bin;
  }
  try {
    const personal = join(homedir(), 'bin');
    const link = join(personal, name);
    if (existsSync(personal) && !existsSync(link)) symlinkSync(bin, link);
  } catch {
    /* no personal bin, no link */
  }
  return bin;
}
