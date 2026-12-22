import type {RoastStage} from '../types/cafe';

export const ROAST_STAGE_OPTIONS: ReadonlyArray<{
  value: RoastStage;
  rangeLabel: string;
}> = [
  {value: '생두 선별', rangeLabel: '0~24%'},
  {value: '1차 크랙', rangeLabel: '25~49%'},
  {value: '로스팅 중', rangeLabel: '50~74%'},
  {value: '테이스팅 점검', rangeLabel: '75~100%'},
];

/**
 * Returns the default roasting stage for a given completion percentage (0~100).
 * Thresholds match the studio's four equal stages:
 * 0~24% 생두 선별, 25~49% 1차 크랙, 50~74% 로스팅 중, 75~100% 테이스팅 점검.
 */
export function getRoastStageForProgress(progress: number): RoastStage {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0));
  if (clamped < 25) return '생두 선별';
  if (clamped < 50) return '1차 크랙';
  if (clamped < 75) return '로스팅 중';
  return '테이스팅 점검';
}
