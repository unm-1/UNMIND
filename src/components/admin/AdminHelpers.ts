import type {RadioLyricLine} from '../../types/cafe';
export {formatSafeErrorMessage} from '../../lib/firebase';

export type ToastKind = 'success' | 'error' | 'info';

export interface AdminToast {
  id: number;
  kind: ToastKind;
  text: string;
}

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

export function formatKoreanDateTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '-';
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd} ${hh}:${min}`;
}

export function formatTimestampTag(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

export function formatSyncedLyricsText(lyrics: RadioLyricLine[]): string {
  return lyrics
    .map(([sec, orig, ko]) => `[${formatTimestampTag(sec)}] ${orig} | ${ko}`)
    .join('\n');
}

/**
 * Parses lines formatted as `[mm:ss.xx] original | korean`, `[ss] original`,
 * or standard `.lrc` files (ignoring metadata headers like `[ti:...]`, supporting `[mm:ss:xx]`
 * and multiple timestamps per line).
 */
export function parseSyncedLyricsText(raw: string): RadioLyricLine[] {
  const cleaned = raw.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const result: RadioLyricLine[] = [];
  let offsetSec = 0;

  for (const line of lines) {
    const offsetMatch = line.match(/^\[offset:([+-]?\d+)\]$/i);
    if (offsetMatch) {
      offsetSec = Number(offsetMatch[1]) / 1000;
      continue;
    }
    if (/^\[(ti|ar|al|au|by|re|ve|length|la|id):.*\]$/i.test(line)) {
      continue;
    }

    const timestamps: number[] = [];
    let body = line;
    while (true) {
      const m = body.match(/^\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]\s*/);
      if (!m) break;
      const mins = Number(m[1]);
      const secs = Number(m[2].replace(':', '.'));
      timestamps.push(mins * 60 + secs);
      body = body.slice(m[0].length);
    }

    if (timestamps.length === 0) {
      const secOnly = line.match(/^\[(\d+(?:\.\d+)?)\]\s*(.+)$/);
      if (secOnly) {
        timestamps.push(Number(secOnly[1]));
        body = secOnly[2];
      } else {
        timestamps.push(0);
      }
    }

    const [origPart, ...koParts] = body.split('|');
    const orig = (origPart ?? '').trim();
    const ko = koParts.join('|').trim();
    if (orig || ko) {
      for (const ts of timestamps) {
        const adjusted = Math.max(0, Math.round((ts + offsetSec) * 100) / 100);
        result.push([adjusted, orig, ko]);
      }
    }
  }
  return result.sort((a, b) => a[0] - b[0]);
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
