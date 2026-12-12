import { describe, expect, it } from 'vitest';
import { getPriorityError, getTimeError, getWeekPlanError, priorityMinutes } from '../shared/stationRules';
import { DEFAULT_TIME_SEGMENTS } from '../shared/workshopContent';

describe('الحصة المتاحة والمنتج الأسبوعي', () => {
  const buckets = { 'core-practice': 'now', 'quick-check': 'now', 'group-showcase': 'shorten', 'card-decor': 'defer' } as const;
  const plan = {
    totalDuration: 45,
    initialSegments: DEFAULT_TIME_SEGMENTS,
    adjustedSegments: DEFAULT_TIME_SEGMENTS.map(s => ({ ...s, minutes: s.minutes + (s.id === 'transitions' ? 2 : s.id === 'buffer' ? -2 : 0) })),
    emergencyTriggered: true,
    adjustmentReason: 'أحمي وقت التحقق باستثمار الهامش.',
  };
  it('charges each task its displayed duration and rejects a plan over 15 minutes', () => {
    expect(priorityMinutes(buckets)).toBe(14);
    expect(getPriorityError(buckets, 'أحمي التدريب والتحقق')).toBe('');
    expect(getPriorityError({ ...buckets, 'group-showcase': 'now' }, 'أحمي التدريب')).toBeTruthy();
  });
  it('requires a feasible baseline and a compensated two-minute event', () => {
    expect(getTimeError(plan)).toBe('');
    expect(getTimeError({ ...plan, emergencyTriggered: false })).toBeTruthy();
    expect(getTimeError({ ...plan, adjustedSegments: plan.initialSegments })).toBeTruthy();
    expect(getTimeError({ ...plan, totalDuration: 44 })).toBeTruthy();
  });
  it('requires all three weekly commitments', () => {
    const week = { practice: 'بطاقة خروج', scheduleAndCount: 'حصتان خلال أسبوع', indicator: 'عدد الإجابات المبررة', baselineNote: '' };
    expect(getWeekPlanError(week)).toBe('');
    expect(getWeekPlanError({ ...week, scheduleAndCount: ' ' })).toBeTruthy();
  });
});
