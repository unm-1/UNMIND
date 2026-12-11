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
 * Parses lines formatted as `[mm:ss.xx] original | korean` (or `[ss] original`).
 */
export function parseSyncedLyricsText(raw: string): RadioLyricLine[] {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const result: RadioLyricLine[] = [];
  for (const line of lines) {
    const match = line.match(/^\[(\d{1,3}):(\d{1,2}(?:\.\d+)?)\]\s*(.+)$/);
    let seconds = 0;
    let body = line;
    if (match) {
      seconds = Number(match[1]) * 60 + Number(match[2]);
      body = match[3];
    } else {
      const secOnly = line.match(/^\[(\d+(?:\.\d+)?)\]\s*(.+)$/);
      if (secOnly) {
        seconds = Number(secOnly[1]);
        body = secOnly[2];
      }
    }
    const [origPart, ...koParts] = body.split('|');
    const orig = (origPart ?? '').trim();
    const ko = koParts.join('|').trim();
    if (orig || ko) {
      result.push([Math.round(seconds * 100) / 100, orig, ko]);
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
