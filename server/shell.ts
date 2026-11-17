import { spawnSync } from 'node:child_process';

/** One shared full shell for the Talk agent and the request worker. It is a
 *  real shell with the user's PATH, not an allowlist. A few irreversible
 *  system commands stay blocked so a bad model turn cannot wipe the machine. */

export interface ShellResult {
  ok: boolean;
  output: string;
  status: number | null;
}

const DESTRUCTIVE: RegExp[] = [
  /\bsudo\b/i,
  /\bmkfs(\.|\s|$)/i,
  /\bdiskutil\s+(erase|reformat|zeroDisk)/i,
  /\bdd\b[^\n]*\bof=\/dev\//i,
  /\b(shutdown|reboot|halt|poweroff)\b/i,
  /\brm\b(?=[^\n]*\s-[a-zA-Z]*[rR])(?=[^\n]*\s-[a-zA-Z]*f)(?=[^\n]*\s(?:\/|~|\$HOME)(?:\s|$|\*))/i,
];

export function destructive(command: string): boolean {
  return DESTRUCTIVE.some((re) => re.test(command));
}

/** Parse a shell command without running it. This catches the broken quoting
 *  and command-substitution mistakes that models make before they reach the
 *  real shell. */
function syntaxError(shellFile: string, command: string): string | null {
  if (process.platform === 'win32') return null;
  const base = shellFile.split('/').pop() ?? '';
  if (!['zsh', 'bash', 'sh', 'dash'].includes(base)) return null;
  try {
    const check = spawnSync(shellFile, ['-n', '-c', command], {
      encoding: 'utf8',
      timeout: 5_000,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, LANG: process.env.LANG || 'en_US.UTF-8' },
    });
    if (check.status === 0) return null;
    const detail = `${check.stderr ?? ''}${check.stdout ?? ''}`.trim();
    return detail || `shell syntax error (exit ${check.status ?? 'signal'})`;
  } catch {
    return null;
  }
}

export function runShell(
  cwd: string,
  command: string,
  timeoutMs = 120_000,
  extraEnv: Record<string, string> = {},
): ShellResult {
  const cmd = String(command ?? '').trim();
  if (!cmd) return { ok: false, output: 'empty command', status: null };
  if (destructive(cmd)) {
    return {
      ok: false,
      output:
        'blocked an irreversible system command (sudo, rm -rf /, rm -rf ~, mkfs, disk erase, dd to a device, shutdown). Ask the person to run it themselves if it is really needed.',
      status: null,
    };
  }

  const shell =
    process.platform === 'win32'
      ? { file: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', cmd] }
      : {
          file: process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/sh'),
          args: ['-lc', cmd],
        };

  const parseError = syntaxError(shell.file, cmd);
  if (parseError) {
    return {
      ok: false,
      output: `shell syntax error — the command was not run. Fix the quoting or command substitution and try again.\n${parseError}`,
      status: null,
    };
  }

  const timeout = Math.max(1_000, Math.min(600_000, Number(timeoutMs) || 120_000));
  const path = [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(':');

  const res = spawnSync(shell.file, shell.args, {
    cwd,
    timeout,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, ...extraEnv, PATH: path, LANG: process.env.LANG || 'en_US.UTF-8' },
  });

  const raw = `${res.stdout ?? ''}${res.stderr ?? ''}`.trim();
  const clipped = raw.length > 30_000 ? `${raw.slice(0, 30_000)}\n… (output truncated)` : raw;

  if (res.error) {
    return {
      ok: false,
      output: `${res.error.message}\n${clipped}`.trim(),
      status: res.status,
    };
  }
  return {
    ok: (res.status ?? 1) === 0,
    output: clipped || `(exit ${res.status})`,
    status: res.status,
  };
}
