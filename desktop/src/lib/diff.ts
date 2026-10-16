/** A tiny line diff for side-by-side display. LCS-based; falls back to a naive
 *  pairing when a file is too large for the O(n·m) table. */
export interface DiffRow {
  type: "equal" | "change" | "del" | "ins";
  left?: { n: number; text: string };
  right?: { n: number; text: string };
}

type Op = { op: "eq" | "del" | "ins"; ai?: number; bi?: number };

export function sideBySide(before: string, after: string, cap = 600): DiffRow[] {
  const a = before ? before.split("\n") : [];
  const b = after ? after.split("\n") : [];

  const ops: Op[] = [];
  if (a.length * b.length > 400_000) {
    // Too big for the table: straight replace.
    a.forEach((_, i) => ops.push({ op: "del", ai: i }));
    b.forEach((_, j) => ops.push({ op: "ins", bi: j }));
  } else {
    const n = a.length;
    const m = b.length;
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        ops.push({ op: "eq", ai: i, bi: j });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ op: "del", ai: i++ });
      } else {
        ops.push({ op: "ins", bi: j++ });
      }
    }
    while (i < n) ops.push({ op: "del", ai: i++ });
    while (j < m) ops.push({ op: "ins", bi: j++ });
  }

  const rows: DiffRow[] = [];
  let k = 0;
  while (k < ops.length) {
    if (ops[k].op === "eq") {
      const o = ops[k];
      rows.push({ type: "equal", left: { n: (o.ai ?? 0) + 1, text: a[o.ai ?? 0] }, right: { n: (o.bi ?? 0) + 1, text: b[o.bi ?? 0] } });
      k++;
      continue;
    }
    const dels: number[] = [];
    const inss: number[] = [];
    while (k < ops.length && ops[k].op !== "eq") {
      if (ops[k].op === "del") dels.push(ops[k].ai as number);
      else inss.push(ops[k].bi as number);
      k++;
    }
    const len = Math.max(dels.length, inss.length);
    for (let t = 0; t < len; t++) {
      const ai = dels[t];
      const bi = inss[t];
      rows.push({
        type: ai !== undefined && bi !== undefined ? "change" : ai !== undefined ? "del" : "ins",
        left: ai !== undefined ? { n: ai + 1, text: a[ai] } : undefined,
        right: bi !== undefined ? { n: bi + 1, text: b[bi] } : undefined,
      });
    }
  }
  return rows.slice(0, cap);
}

export function diffStat(rows: DiffRow[]): { add: number; del: number } {
  let add = 0;
  let del = 0;
  for (const r of rows) {
    if (r.right && (r.type === "ins" || r.type === "change")) add++;
    if (r.left && (r.type === "del" || r.type === "change")) del++;
  }
  return { add, del };
}
