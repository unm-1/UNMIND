import type {
  AdminDefaultTimePreset,
  SeasonType,
  TimeOfDay,
} from '../types/cafe';

export interface AutoSyncedEnvironment {
  season: SeasonType;
  timePreset: AdminDefaultTimePreset;
  timeOfDay: TimeOfDay;
}

/**
 * Maps local calendar month (1~12) to café season.
 * - 봄: 3~5월 / 여름: 6~8월 / 가을: 9~11월 / 겨울: 12~2월
 */
export function getSeasonForDate(date: Date = new Date()): SeasonType {
  const month = date.getMonth() + 1;
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

/**
 * Maps local hour (0~23) to café time-of-day preset.
 * - 아침(dawn): 05:00~09:59
 * - 낮(day): 10:00~16:59
 * - 저녁(dusk): 17:00~19:59
 * - 밤(night): 20:00~04:59
 */
export function getTimePresetForDate(
  date: Date = new Date()
): AdminDefaultTimePreset {
  const hour = date.getHours();
  if (hour >= 5 && hour < 10) return 'dawn';
  if (hour >= 10 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

export function timePresetToTimeOfDay(
  preset: AdminDefaultTimePreset
): TimeOfDay {
  return preset === 'dusk' || preset === 'night' ? 'evening' : 'morning';
}

export function getAutoSyncedEnvironment(
  date: Date = new Date()
): AutoSyncedEnvironment {
  const timePreset = getTimePresetForDate(date);
  return {
    season: getSeasonForDate(date),
    timePreset,
    timeOfDay: timePresetToTimeOfDay(timePreset),
  };
}
