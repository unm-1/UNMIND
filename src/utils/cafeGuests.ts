import type {
  AdminDefaultTimePreset,
  CafeGuestCharacter,
  GuestSceneType,
  GuestTimeSlot,
  TimeOfDay,
} from '../types/cafe';
import {
  sanitizeCatalogText,
  sanitizeCatalogUrl,
  sanitizeFirestoreValue,
} from './workCatalog';

export const GUEST_TIME_SLOT_OPTIONS: Array<{
  value: GuestTimeSlot;
  label: string;
  shortLabel: string;
}> = [
  {value: 'all', label: '전체 시간대 (항상 등장)', shortLabel: '전체'},
  {value: 'morning', label: '아침 (Dawn)', shortLabel: '아침'},
  {value: 'day', label: '낮 (Day)', shortLabel: '낮'},
  {value: 'evening', label: '저녁 (Dusk)', shortLabel: '저녁'},
  {value: 'night', label: '밤 (Night)', shortLabel: '밤'},
];

export const GUEST_SCENE_OPTIONS: Array<{
  value: GuestSceneType;
  label: string;
  shortLabel: string;
}> = [
  {value: 'interior', label: '실내 (카페 내부)', shortLabel: '실내'},
  {value: 'exterior', label: '실외 (카페 외부)', shortLabel: '실외'},
  {value: 'both', label: '실내·실외 모두', shortLabel: '실내·외'},
];

export const GUEST_COORD_BOUNDS = {
  minX: 5,
  maxX: 95,
  minY: 35,
  maxY: 95,
} as const;

export const GUEST_SCALE_BOUNDS = {
  min: 0.4,
  max: 2.5,
} as const;

export function isDataOrBase64ImageUrl(raw?: string): boolean {
  const value = (raw ?? '').trim();
  if (!value) return false;
  return /^(data|blob):/i.test(value) || /;base64,/i.test(value);
}

/**
 * Only allows https://, http://, or relative / paths.
 * Explicitly blocks Base64 (`data:`) and `blob:` URLs so Firestore never stores binary blobs.
 */
export function sanitizeGuestImageUrl(raw?: string): string {
  const value = (raw ?? '').trim();
  if (!value || isDataOrBase64ImageUrl(value)) return '';
  return sanitizeCatalogUrl(value);
}

export function clampGuestCoordinates(
  x: number,
  y: number
): {x: number; y: number} {
  const safeX = Number.isFinite(x) ? x : 50;
  const safeY = Number.isFinite(y) ? y : 84;
  return {
    x:
      Math.round(
        Math.max(GUEST_COORD_BOUNDS.minX, Math.min(GUEST_COORD_BOUNDS.maxX, safeX)) * 10
      ) / 10,
    y:
      Math.round(
        Math.max(GUEST_COORD_BOUNDS.minY, Math.min(GUEST_COORD_BOUNDS.maxY, safeY)) * 10
      ) / 10,
  };
}

export function clampGuestScale(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 1;
  return (
    Math.round(
      Math.max(GUEST_SCALE_BOUNDS.min, Math.min(GUEST_SCALE_BOUNDS.max, num)) * 100
    ) / 100
  );
}

export function normalizeGuestTimeSlot(raw: unknown): GuestTimeSlot {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'dawn') return 'morning';
  if (val === 'dusk') return 'evening';
  if (
    val === 'morning' ||
    val === 'day' ||
    val === 'evening' ||
    val === 'night' ||
    val === 'all'
  ) {
    return val;
  }
  return 'all';
}

export function normalizeGuestScene(raw: unknown): GuestSceneType {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'exterior' || val === 'both' || val === 'interior') {
    return val;
  }
  return 'interior';
}

export function doesGuestMatchScene(
  guestScene: GuestSceneType | undefined,
  activeScene: 'interior' | 'exterior'
): boolean {
  const normalized = normalizeGuestScene(guestScene);
  if (normalized === 'both') return true;
  return normalized === activeScene;
}

export function makeGuestId(seed?: string): string {
  const cleanSeed = (seed ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleanSeed) return cleanSeed;
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 10);
  return `guest-${Date.now().toString(36)}-${rand}`;
}

export function sanitizeGuestDialogues(rawList: unknown): string[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .slice(0, 20)
    .map((line) => sanitizeCatalogText(line, 180))
    .filter(Boolean);
}

export function sanitizeCafeGuests(rawList?: unknown): CafeGuestCharacter[] {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set<string>();
  const cleaned: CafeGuestCharacter[] = [];

  rawList.slice(0, 40).forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const raw = item as Partial<CafeGuestCharacter>;
    const name = sanitizeCatalogText(raw.name, 80);
    if (!name) return;

    const rawId = String(raw.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '');
    const id = rawId && !seenIds.has(rawId) ? rawId : makeGuestId(`guest-${idx + 1}`);
    if (seenIds.has(id)) return;
    seenIds.add(id);

    const coords = clampGuestCoordinates(Number(raw.defaultX), Number(raw.defaultY));
    const layerOrder = Number.isFinite(Number(raw.layerOrder))
      ? Math.max(1, Math.min(99, Math.round(Number(raw.layerOrder))))
      : idx + 1;
    const spawnProbability = Number.isFinite(Number(raw.spawnProbability))
      ? Math.max(0, Math.min(100, Math.round(Number(raw.spawnProbability))))
      : 100;
    const moveRange = Number.isFinite(Number(raw.moveRange))
      ? Math.max(0, Math.min(35, Math.round(Number(raw.moveRange) * 10) / 10))
      : 8;
    const sortOrder = Number.isFinite(Number(raw.sortOrder))
      ? Math.round(Number(raw.sortOrder))
      : idx + 1;
    const workId = sanitizeCatalogText(raw.workId ?? '', 80).replace(/[^a-zA-Z0-9_-]/g, '');

    const entry: CafeGuestCharacter = {
      id,
      name,
      ...(workId ? {workId} : {}),
      imageUrl: sanitizeGuestImageUrl(raw.imageUrl),
      scale: clampGuestScale(raw.scale),
      flipX: Boolean(raw.flipX),
      layerOrder,
      defaultX: coords.x,
      defaultY: coords.y,
      isVisible: raw.isVisible !== false,
      scene: normalizeGuestScene(raw.scene),
      timeSlot: normalizeGuestTimeSlot(raw.timeSlot),
      isRandomSpawn: Boolean(raw.isRandomSpawn),
      spawnProbability,
      movementEnabled: Boolean(raw.movementEnabled),
      moveRange,
      dialogueEnabled: raw.dialogueEnabled !== false,
      dialogues: sanitizeGuestDialogues(raw.dialogues),
      sortOrder,
    };

    cleaned.push(sanitizeFirestoreValue(entry));
  });

  return cleaned.sort(
    (a, b) => a.sortOrder - b.sortOrder || a.layerOrder - b.layerOrder || a.name.localeCompare(b.name, 'ko')
  );
}

/**
 * Strips non-public (`isVisible === false`) guests before passing data into public visitor views.
 */
export function stripPrivateGuests(guests?: CafeGuestCharacter[]): CafeGuestCharacter[] {
  if (!Array.isArray(guests)) return [];
  return sanitizeCafeGuests(guests).filter((g) => g.isVisible !== false);
}

export function timePresetToGuestSlot(
  preset?: AdminDefaultTimePreset,
  fallbackTimeOfDay?: TimeOfDay
): Exclude<GuestTimeSlot, 'all'> {
  if (preset === 'dawn') return 'morning';
  if (preset === 'day') return 'day';
  if (preset === 'dusk') return 'evening';
  if (preset === 'night') return 'night';
  return fallbackTimeOfDay === 'evening' ? 'night' : 'day';
}

export function doesGuestMatchTimeSlot(
  slot: GuestTimeSlot | undefined,
  timePreset?: AdminDefaultTimePreset,
  fallbackTimeOfDay?: TimeOfDay
): boolean {
  const normalized = normalizeGuestTimeSlot(slot);
  if (normalized === 'all') return true;
  if (timePreset) {
    return normalized === timePresetToGuestSlot(timePreset, fallbackTimeOfDay);
  }
  if (fallbackTimeOfDay === 'evening') {
    return normalized === 'evening' || normalized === 'night';
  }
  return normalized === 'morning' || normalized === 'day';
}

export function evaluateGuestRandomSpawn(
  guest: CafeGuestCharacter,
  sessionRolls: Record<string, number>
): boolean {
  if (!guest.isRandomSpawn) return true;
  const prob = Math.max(0, Math.min(100, Number(guest.spawnProbability) || 0));
  if (prob <= 0) return false;
  if (prob >= 100) return true;
  const roll = sessionRolls[guest.id] ?? 0;
  return roll * 100 < prob;
}

export const GUEST_DIALOGUES_MAX_COUNT = 20;
export const GUEST_DIALOGUE_MAX_LENGTH = 180;

export interface ParsedBulkDialogueItem {
  lineNumber: number;
  text: string;
  length: number;
  exceedsMaxLength: boolean;
  duplicateSource: 'existing' | 'batch' | null;
  willSkip: boolean;
}

export interface BulkDialogueParseResult {
  items: ParsedBulkDialogueItem[];
  emptyLineCount: number;
  keptCount: number;
  duplicateCount: number;
  skippedDuplicateCount: number;
  tooLongItems: ParsedBulkDialogueItem[];
  resultingDialogues: string[];
  resultingCount: number;
  exceedsMaxCount: boolean;
  errors: string[];
  hasErrors: boolean;
}

/**
 * Strips unsafe control chars and angle brackets without truncating length,
 * preserving quotes and translations such as `❝Benvenuta, bimba.❞(어서 와, 아가.)`.
 */
export function cleanDialogueLineWithoutTruncation(raw: string): string {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim();
}

export function parseGuestDialoguesBulk(params: {
  rawText: string;
  existingDialogues: string[];
  mode: 'append' | 'replace';
  skipDuplicates: boolean;
}): BulkDialogueParseResult {
  const {rawText, existingDialogues, mode, skipDuplicates} = params;
  const rawLines = rawText.replace(/\r\n?/g, '\n').split('\n');

  const existingSet = new Set(
    mode === 'append'
      ? existingDialogues.map((line) => line.trim()).filter(Boolean)
      : []
  );
  const seenInBatch = new Set<string>();

  let emptyLineCount = 0;
  const items: ParsedBulkDialogueItem[] = [];

  rawLines.forEach((rawLine, idx) => {
    const cleaned = cleanDialogueLineWithoutTruncation(rawLine);
    if (!cleaned) {
      emptyLineCount += 1;
      return;
    }

    const duplicateSource: 'existing' | 'batch' | null = existingSet.has(cleaned)
      ? 'existing'
      : seenInBatch.has(cleaned)
        ? 'batch'
        : null;
    seenInBatch.add(cleaned);

    const willSkip = Boolean(skipDuplicates && duplicateSource !== null);
    const length = cleaned.length;
    const exceedsMaxLength = length > GUEST_DIALOGUE_MAX_LENGTH;

    items.push({
      lineNumber: idx + 1,
      text: cleaned,
      length,
      exceedsMaxLength,
      duplicateSource,
      willSkip,
    });
  });

  const keptItems = items.filter((it) => !it.willSkip);
  const duplicateCount = items.filter((it) => it.duplicateSource !== null).length;
  const skippedDuplicateCount = items.filter((it) => it.willSkip).length;
  const tooLongItems = keptItems.filter((it) => it.exceedsMaxLength);

  const baseList = mode === 'append' ? existingDialogues : [];
  const resultingDialogues = [...baseList, ...keptItems.map((it) => it.text)];
  const resultingCount = resultingDialogues.length;
  const exceedsMaxCount = resultingCount > GUEST_DIALOGUES_MAX_COUNT;

  const errors: string[] = [];
  if (tooLongItems.length > 0) {
    const preview = tooLongItems
      .slice(0, 3)
      .map((it) => `${it.lineNumber}줄(${it.length}자)`)
      .join(', ');
    errors.push(
      `대사별 ${GUEST_DIALOGUE_MAX_LENGTH}자 제한을 초과한 줄이 ${tooLongItems.length}개 있습니다 [${preview}]. 임의로 잘라내지 않으므로 글자 수를 조정한 뒤 다시 적용해 주세요.`
    );
  }
  if (exceedsMaxCount) {
    errors.push(
      `적용 후 대사가 ${resultingCount}개가 되어 최대 ${GUEST_DIALOGUES_MAX_COUNT}개 제한을 초과합니다. 임의로 삭제하지 않으므로 줄 수를 줄이거나 '기존 대사 전체 교체'를 선택해 주세요.`
    );
  }

  return {
    items,
    emptyLineCount,
    keptCount: keptItems.length,
    duplicateCount,
    skippedDuplicateCount,
    tooLongItems,
    resultingDialogues,
    resultingCount,
    exceedsMaxCount,
    errors,
    hasErrors: errors.length > 0,
  };
}

export function cloneGuestAsHiddenDuplicate(
  source: CafeGuestCharacter,
  nextId: string,
  nextSortOrder: number
): CafeGuestCharacter {
  const [cleanSource] = sanitizeCafeGuests([source]);
  const base = cleanSource ?? source;
  const duplicateName = sanitizeCatalogText(`${base.name} (복제)`, 80) || `${base.name} (복제)`;
  return sanitizeFirestoreValue({
    ...base,
    id: nextId,
    name: duplicateName,
    isVisible: false,
    sortOrder: nextSortOrder,
    dialogues: [...base.dialogues],
  });
}

