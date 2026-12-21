import type {BaristaDialogueEntry, MouseExpressionKey} from '../types/cafe';

export const BARISTA_DIALOGUES_MAX_COUNT = 30;
export const BARISTA_DIALOGUE_MAX_LENGTH = 240;

export const MOUSE_EXPRESSION_OPTIONS: ReadonlyArray<{
  value: MouseExpressionKey;
  label: string;
}> = [
  {value: 'smile', label: '방긋 미소'},
  {value: 'blush', label: '수줍 발그레'},
  {value: 'surprised', label: '깜짝 놀람'},
  {value: 'confused', label: '갸우뚱'},
  {value: 'skeptical', label: '지긋이 의심'},
  {value: 'worried', label: '바쁨·허둥지둥'},
  {value: 'tear', label: '감동·울먹'},
];

const VALID_EXPRESSION_KEYS = new Set<MouseExpressionKey>(
  MOUSE_EXPRESSION_OPTIONS.map((opt) => opt.value)
);

export const DEFAULT_BARISTA_DIALOGUES: BaristaDialogueEntry[] = [
  {
    id: 'barista-def-1',
    expression: 'smile',
    line: '“어서 오세요! 주문하시겠어요? 저를 드래그하면 원하는 자리로 옮겨드릴 수 있어요!”',
  },
  {
    id: 'barista-def-2',
    expression: 'blush',
    line: '“찍찍! 오늘 시그니처 라떼 거품이 유난히 포근하게 올라갔어요… 헤헤.”',
  },
  {
    id: 'barista-def-3',
    expression: 'surprised',
    line: '“앗, 깜짝이야! 방금 신작 블렌드 로스팅 타이머가 울렸어요!”',
  },
  {
    id: 'barista-def-4',
    expression: 'worried',
    line: '“후다닥! 잠깐만요 손님, 에스프레소 샷 빼느라 손이 두 개론 모자라요!”',
  },
  {
    id: 'barista-def-5',
    expression: 'confused',
    line: '“음…? 영수증 용지가 어디 갔지… 아, 카운터 서랍에 넣어뒀었죠!”',
  },
  {
    id: 'barista-def-6',
    expression: 'skeptical',
    line: '“잠깐만요 손님! 설마 STAFF ONLY 문 안쪽을 훔쳐보려는 건 아니죠…?”',
  },
  {
    id: 'barista-def-7',
    expression: 'tear',
    line: '“찍찍… 단골 손님이 카페에 다시 찾아와 주셔서 너무 감동이에요!”',
  },
  {
    id: 'barista-def-8',
    expression: 'smile',
    line: '“우편함에 편지를 넣어주시면 카페 마감 후에 소중히 읽어볼게요!”',
  },
];

export function cloneDefaultBaristaDialogues(): BaristaDialogueEntry[] {
  return DEFAULT_BARISTA_DIALOGUES.map((entry) => ({...entry}));
}

export function sanitizeBaristaDialogues(raw: unknown): BaristaDialogueEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: BaristaDialogueEntry[] = [];
  raw.slice(0, BARISTA_DIALOGUES_MAX_COUNT).forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Partial<BaristaDialogueEntry>;
    const line = String(rec.line ?? '')
      .replace(/\r\n?/g, ' ')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, BARISTA_DIALOGUE_MAX_LENGTH);
    if (!line) return;
    const rawExpr = rec.expression as MouseExpressionKey;
    const expression: MouseExpressionKey = VALID_EXPRESSION_KEYS.has(rawExpr)
      ? rawExpr
      : 'smile';
    const rawId = typeof rec.id === 'string' ? rec.id.trim() : '';
    result.push({
      id: rawId || `barista-${idx + 1}`,
      expression,
      line,
    });
  });
  return result;
}

export function resolveBaristaDialogues(
  custom?: BaristaDialogueEntry[] | null
): BaristaDialogueEntry[] {
  const sanitized = sanitizeBaristaDialogues(custom);
  return sanitized.length > 0 ? sanitized : DEFAULT_BARISTA_DIALOGUES;
}
