export const COLORS = {
  cmd: '#5fd7ff',
  meta: '#808080',
  ok: '#5fd75f',
  warn: '#ffd75f',
  err: '#ff5f5f',
  hi: '#ff5fd7',
  fg: '#e4e4e4',
  bgDim: '#262626',
};

export const SPINNER = ['⠋','⠙','⠹','⠸','⠼','⠴','⠦','⠧','⠇','⠏'];

export const ICONS = { ok: '✓', err: '✗', warn: '⚠', dot: '●', play: '⏵', pause: '⏸' };

export const BORDERS = {
  rounded: { tl:'╭', tr:'╮', bl:'╰', br:'╯', h:'─', v:'│' },
  single:  { tl:'┌', tr:'┐', bl:'└', br:'┘', h:'─', v:'│' },
  double:  { tl:'╔', tr:'╗', bl:'╚', br:'╝', h:'═', v:'║' },
};

export function bar(filled: number, total: number, width = 24): string {
  const pct = total === 0 ? 0 : filled / total;
  const n = Math.round(pct * width);
  return '█'.repeat(n) + '░'.repeat(width - n);
}
