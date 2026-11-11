/**
 * Compact, comparable summaries of test/build output. The worklog shows the
 * first line of a result; for a check that line should be the verdict, not a
 * working directory or a shell echo.
 */
export interface CheckSummary {
  ok: boolean;
  line: string;
}

const CHECK_COMMAND =
  /(?:^|[;&|]\s*)(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|build|lint|check|typecheck)\b|(?:npx\s+)?(?:vitest|jest|pytest|tsc|eslint|stylelint|vite\s+build|next\s+build|astro\s+build)\b|cargo\s+(?:test|check|build|clippy)\b|go\s+(?:test|build|vet)\b|(?:make|just)\s+\S*(?:test|check|lint|build)\b)/i;

const LOCATION = /\b((?:[\w.@-]+\/)*[\w.@-]+\.(?:tsx?|jsx?|mjs|cjs|css|scss|sass|less|py|go|rs|rb|java|kt|swift|php|vue|svelte|astro|md))(?::(\d+)(?::(\d+))?|\s*\((\d+),\s*(\d+)\))/;

function count(value: string | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function location(output: string): string {
  for (const line of output.split('\n')) {
    if (/https?:\/\//.test(line)) continue;
    const m = LOCATION.exec(line);
    if (!m) continue;
    const path = m[1].replace(/^\.\//, '');
    if (path.includes('node_modules/')) continue;
    const lineNo = m[2] ?? m[4];
    const col = m[3] ?? m[5];
    return `${path}:${lineNo}${col ? `:${col}` : ''}`;
  }
  return '';
}

function withLocation(line: string, output: string): string {
  const at = location(output);
  return at ? `${line}, first at ${at}` : line;
}

/** Returns null when the command is not a check or the output has no verdict. */
export function summarizeCheck(command: string, output: string): CheckSummary | null {
  const cmd = String(command ?? '');
  if (!CHECK_COMMAND.test(cmd)) return null;
  const text = String(output ?? '');
  if (!text.trim()) return null;

  // Cargo: test result: ok. 12 passed; 0 failed; 0 ignored
  const cargo = /test result:\s*(ok|FAILED)\.\s*(\d+)\s+passed;\s*(\d+)\s+failed/i.exec(text);
  if (cargo) {
    const passed = count(cargo[2]);
    const failed = count(cargo[3]);
    return {
      ok: cargo[1].toLowerCase() === 'ok' && failed === 0,
      line: withLocation(`${failed} failed, ${passed} passed`, text),
    };
  }

  // Jest: Tests: 1 failed, 11 passed, 12 total
  const jest = /Tests:\s+(?:(\d+)\s+failed,\s*)?(\d+)\s+passed,\s*(\d+)\s+total/i.exec(text);
  if (jest) {
    const failed = count(jest[1]);
    const passed = count(jest[2]);
    return { ok: failed === 0, line: withLocation(`${failed} failed, ${passed} passed`, text) };
  }

  // Vitest: Tests  1 failed | 11 passed (12)
  const vitest = /Tests\s+(?:(\d+)\s+failed\s*\|\s*)?(\d+)\s+passed\s*\((\d+)\)/i.exec(text);
  if (vitest) {
    const failed = count(vitest[1]);
    const passed = count(vitest[2]);
    return { ok: failed === 0, line: withLocation(`${failed} failed, ${passed} passed`, text) };
  }

  // Pytest: = 1 failed, 11 passed, 2 skipped in 0.42s
  const pytest =
    /=\s+(?:(\d+)\s+failed,\s*)?(\d+)\s+passed(?:,\s*\d+\s+skipped)?\s+in\s+[\d.]+s/i.exec(text) ??
    /=\s+(\d+)\s+failed(?:\s+in|\s*,)/i.exec(text);
  if (pytest) {
    const failed = count(pytest[1]);
    const passed = count(pytest[2]);
    return { ok: failed === 0, line: withLocation(`${failed} failed, ${passed} passed`, text) };
  }

  // Go: ok  pkg  0.12s  /  FAIL  pkg  0.12s
  const go = /^(ok|FAIL)\s+\S+/m.exec(text);
  if (go) {
    return {
      ok: go[1] === 'ok',
      line: withLocation(go[1] === 'ok' ? 'tests passed' : 'tests failed', text),
    };
  }

  // TypeScript: count diagnostics, not the words "error TS" in prose.
  const tsErrors = text.match(/error TS\d+/g);
  if (tsErrors?.length) {
    const n = tsErrors.length;
    return { ok: false, line: withLocation(`${n} type error${n === 1 ? '' : 's'}`, text) };
  }

  // ESLint: ✖ 3 problems (1 error, 2 warnings)
  const eslint = /(\d+)\s+problems?\s+\((\d+)\s+errors?,\s*(\d+)\s+warnings?\)/i.exec(text);
  if (eslint) {
    const problems = count(eslint[1]);
    const errors = count(eslint[2]);
    return {
      ok: errors === 0,
      line: withLocation(`${problems} lint problem${problems === 1 ? '' : 's'}`, text),
    };
  }

  // Generic pass/fail counts, only when both numbers are explicit.
  const failedFirst = /(\d+)\s+failed[,\s]+(\d+)\s+passed/i.exec(text);
  const passedFirst = /(\d+)\s+passed[,\s]+(\d+)\s+failed/i.exec(text);
  if (failedFirst || passedFirst) {
    const failed = count(failedFirst ? failedFirst[1] : passedFirst![2]);
    const passed = count(failedFirst ? failedFirst[2] : passedFirst![1]);
    return { ok: failed === 0, line: withLocation(`${failed} failed, ${passed} passed`, text) };
  }

  // Build tools.
  const build = /\b(built in|compiled successfully|build succeeded|built successfully)\b/i.test(text);
  const buildFail = /\b(build failed|failed to compile|error during build|compilation failed)\b/i.test(text);
  if (build || buildFail) {
    return { ok: build && !buildFail, line: withLocation(buildFail ? 'build failed' : 'build passed', text) };
  }

  // Last resort: a check command that clearly says it failed.
  if (/\b(FAIL|failed|error)\b/.test(text)) {
    return { ok: false, line: withLocation('check failed', text) };
  }
  if (/\b(passed|success|ok)\b/i.test(text)) {
    return { ok: true, line: 'check passed' };
  }
  return null;
}
