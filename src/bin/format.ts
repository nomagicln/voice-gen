export type Cell = string | number | undefined | null;

function visibleWidth(s: string): number {
  // strip ANSI then count: CJK / wide chars count as 2
  const stripped = s.replace(/\x1b\[[0-9;]*m/g, '');
  let w = 0;
  for (const ch of stripped) {
    const code = ch.codePointAt(0)!;
    if (code >= 0x1100 && (
      code <= 0x115f ||
      (code >= 0x2e80 && code <= 0x303e) ||
      (code >= 0x3041 && code <= 0x33ff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0xa000 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe4f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6)
    )) {
      w += 2;
    } else {
      w += 1;
    }
  }
  return w;
}

function pad(s: string, n: number): string {
  const w = visibleWidth(s);
  return w >= n ? s : s + ' '.repeat(n - w);
}

export function table(headers: string[], rows: Cell[][]): string {
  const cols = headers.length;
  const widths = headers.map((h) => visibleWidth(h));
  for (const row of rows) {
    for (let i = 0; i < cols; i++) {
      const cell = row[i] == null ? '' : String(row[i]);
      const w = visibleWidth(cell);
      if (w > widths[i]) widths[i] = w;
    }
  }
  const sep = widths.map((w) => '-'.repeat(w)).join('  ');
  const head = headers.map((h, i) => pad(h, widths[i])).join('  ');
  const body = rows
    .map((row) =>
      row.map((c, i) => pad(c == null ? '' : String(c), widths[i])).join('  '),
    )
    .join('\n');
  return rows.length === 0 ? `${head}\n${sep}` : `${head}\n${sep}\n${body}`;
}

export function kv(pairs: Array<[string, Cell]>): string {
  const keyWidth = Math.max(...pairs.map(([k]) => visibleWidth(k)));
  return pairs
    .map(([k, v]) => `${pad(k, keyWidth)}  ${v == null ? '' : String(v)}`)
    .join('\n');
}
