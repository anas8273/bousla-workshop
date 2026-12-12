import { CLASSROOM_SCENARIO_OPTIONS, DEFAULT_TIME_SEGMENTS } from '../shared/workshopContent';
import { getPriorityError, getTimeError, getWeekPlanError } from '../shared/stationRules';
import type { StationKey, TimeStationData, WeekPlanData } from '../shared/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function stationError(station: StationKey, data: unknown, status: 'saved' | 'draft'): string {
  const invalid = 'راجعي حقول المحطة قبل الحفظ.';
  if (!isRecord(data)) return invalid;
  const saved = status === 'saved';
  const text = (key: string, min: number) => typeof data[key] === 'string' && data[key].trim().length >= min;
  const special = ['buckets', 'initialSegments', 'adjustedSegments', 'emergencyTriggered', 'totalDuration'];
  if (Object.entries(data).some(([key, val]) => !special.includes(key) && (typeof val !== 'string' || val.length > 5000))) return invalid;
  switch (station) {
    case 'goal':
      return !saved || (text('goalStatement', 6) && text('evidenceTask', 5)) ? '' : 'يلزم هدف تعليمي ودليل تحقق فردي.';
    case 'priority': {
      if (!isRecord(data.buckets) || Object.values(data.buckets).some(v => !['now','shorten','defer'].includes(String(v)))) return invalid;
      return saved ? getPriorityError(data.buckets as Record<string, 'now' | 'shorten' | 'defer'>, String(data.justification ?? '')) : '';
    }
    case 'time': {
      for (const segments of [data.initialSegments, data.adjustedSegments]) {
        if (!Array.isArray(segments) || segments.length !== DEFAULT_TIME_SEGMENTS.length ||
          new Set(segments.map(s => s?.id)).size !== segments.length ||
          segments.some(s => !isRecord(s) || !DEFAULT_TIME_SEGMENTS.some(t => t.id === s.id) ||
            typeof s.label !== 'string' || typeof s.color !== 'string' || typeof s.minutes !== 'number' ||
            !Number.isInteger(s.minutes) || s.minutes < 0 || s.minutes > 240)) return invalid;
      }
      if (typeof data.totalDuration !== 'number' || !Number.isInteger(data.totalDuration) || data.totalDuration < 1 || data.totalDuration > 240 ||
          typeof data.emergencyTriggered !== 'boolean' || typeof data.adjustmentReason !== 'string') return invalid;
      return saved ? getTimeError(data as unknown as TimeStationData) : '';
    }
    case 'classroom':
      return !saved || (CLASSROOM_SCENARIO_OPTIONS.some(o => o.id === data.selectedOptionId) && text('spokenSentence', 5) &&
        text('routineStep1', 3) && text('routineStep2', 3) && text('routineStep3', 3)) ? '' : 'اختاري استجابة للموقف واكتبي العبارة وخطوات الروتين الثلاث.';
    case 'week_plan':
      if (saved && !['practice', 'scheduleAndCount', 'indicator'].every(key => text(key, 1))) return 'أكملي الممارسة وموعد التطبيق ومؤشر المتابعة.';
      return saved ? getWeekPlanError(data as unknown as WeekPlanData) : '';
  }
}
