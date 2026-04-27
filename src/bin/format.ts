import { visibleWidth, padRight as pad } from '../util/width.js';

export type Cell = string | number | undefined | null;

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
