import { DEFAULT_TIME_SEGMENTS, PRIORITY_TASKS } from './workshopContent';
import type { PriorityStationData, TimeStationData, WeekPlanData } from './types';

export function priorityMinutes(buckets: PriorityStationData['buckets']) {
  return PRIORITY_TASKS.reduce((sum, task) => sum +
    (buckets[task.id] === 'now' ? task.estimatedMinutes : buckets[task.id] === 'shorten' ? 2 : 0), 0);
}

export function getPriorityError(buckets: PriorityStationData['buckets'], justification: string) {
  if (!PRIORITY_TASKS.every(task => ['now', 'shorten', 'defer'].includes(buckets[task.id]))) {
    return 'صنّفي المهام الأربع قبل حفظ قرارك.';
  }
  if (!PRIORITY_TASKS.some(task => buckets[task.id] === 'now')) return 'اختاري مهمة واحدة على الأقل تنفذينها الآن.';
  if (priorityMinutes(buckets) > 15) return 'الوقت المتاح ١٥ دقيقة. اختصري مهمة أو أجّليها ثم احفظي قرارك.';
  if (justification.trim().length < 5) return 'اكتبي سبب قرارك وعلاقته بالتعلم.';
  return '';
}

export function getTimeError(data: TimeStationData) {
  const { totalDuration, initialSegments, adjustedSegments } = data;
  if (!Number.isInteger(totalDuration) || totalDuration < 10 || totalDuration > 180) return 'أدخلي مدة بين ١٠ و١٨٠ دقيقة.';
  if (!data.emergencyTriggered) return 'وازني خطتك الأولى ثم شغّلي الحدث الطارئ وعدّلي التوزيع.';
  for (const segments of [initialSegments, adjustedSegments]) {
    if (segments.length !== DEFAULT_TIME_SEGMENTS.length ||
        !DEFAULT_TIME_SEGMENTS.every(({ id }) => segments.some(segment => segment.id === id)) ||
        !segments.every(segment => Number.isInteger(segment.minutes) && segment.minutes >= 0) ||
        segments.reduce((sum, segment) => sum + segment.minutes, 0) !== totalDuration) {
      return 'يجب أن يساوي مجموع كل من الخطة الأولى والمعدّلة مدة الحصة.';
    }
    const minutes = (id: string) => segments.find(segment => segment.id === id)?.minutes ?? 0;
    if (minutes('guided') + minutes('independent') === 0 || minutes('assessment') === 0) {
      return 'خصّصي وقتًا للممارسة ووقتًا للتحقق من التعلم في الخطتين.';
    }
  }
  const transitionMinutes = (segments: TimeStationData['initialSegments']) =>
    segments.find(segment => segment.id === 'transitions')!.minutes;
  if (transitionMinutes(adjustedSegments) < transitionMinutes(initialSegments) + 2) {
    return 'استغرقت الانتقالات دقيقتين إضافيتين. عوّضي الدقيقتين من جزء آخر.';
  }
  if (data.adjustmentReason.trim().length < 5) return 'فسّري تعديلك في سطر قصير.';
  return '';
}

export function getWeekPlanError(data: WeekPlanData) {
  return [data.practice, data.scheduleAndCount, data.indicator].every(value => value.trim().length >= 3)
    ? '' : 'أكملي الممارسة وموعد التجريب ومؤشر الملاحظة قبل حفظ خطة الأسبوع.';
}
