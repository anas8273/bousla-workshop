import type { WorkshopStage } from './types';
import {
  POST_ASSESSMENT_QUESTIONS,
  PRE_ASSESSMENT_QUESTIONS,
  STAGE_ORDER,
} from './workshopContent';

export interface SkillBreakdownItem {
  axis: 'goal' | 'priority' | 'time' | 'classroom';
  axisLabel: string;
  preCorrectCount: number;
  postCorrectCount: number;
  prePercent: number | null;
  postPercent: number | null;
  diff: number | null;
}

export interface PairedAttemptInput {
  participantId: string;
  attendanceApproved?: boolean;
  pre?: {
    score: number;
    maxScore: number;
    isLate: boolean;
    answers: Record<string, string>;
  } | null;
  post?: {
    score: number;
    maxScore: number;
    answers: Record<string, string>;
  } | null;
}

export interface ImpactSummary {
  totalParticipants: number;
  approvedAttendanceCount: number;
  preCount: number;
  postCount: number;
  matchedPairsCount: number;
  preOnlyCount: number;
  postOnlyCount: number;
  latePreExcludedCount: number;
  noAssessmentCount: number;
  hasSufficientData: boolean;
  preAvgScore: number | null;
  postAvgScore: number | null;
  preAvgPercent: number | null;
  postAvgPercent: number | null;
  pointDiff: number | null;
  percentagePointDiff: number | null;
  improvedCount: number;
  unchangedCount: number;
  declinedCount: number;
  skillBreakdown: SkillBreakdownItem[];
}

/**
 * Computes honest paired-only pre/post impact statistics.
 * Rules enforced:
 * 1. Only participants with BOTH a valid (non-late) pre-test AND a completed post-test enter paired comparison.
 * 2. Score 0 is treated as a valid numeric score; missing values are NEVER converted to 0.
 * 3. Matched means and differences are calculated BEFORE rounding (rounded to 2 decimal places).
 * 4. Score declines are preserved honestly and never clamped to 0.
 * 5. Returns hasSufficientData=false when matchedPairsCount === 0.
 */
export function computePairedImpact(inputs: PairedAttemptInput[]): ImpactSummary {
  let approvedAttendanceCount = 0;
  let preCount = 0;
  let postCount = 0;
  let matchedPairsCount = 0;
  let preOnlyCount = 0;
  let postOnlyCount = 0;
  let latePreExcludedCount = 0;
  let noAssessmentCount = 0;

  let preSum = 0;
  let postSum = 0;
  let prePctSum = 0;
  let postPctSum = 0;

  let improvedCount = 0;
  let unchangedCount = 0;
  let declinedCount = 0;

  const skillPairs = PRE_ASSESSMENT_QUESTIONS.map((preQ) => {
    const postQ = POST_ASSESSMENT_QUESTIONS.find((q) => q.axis === preQ.axis);
    return {
      axis: preQ.axis,
      axisLabel: preQ.axisLabel,
      preId: preQ.id,
      preCorrectKey: preQ.correctKey,
      postId: postQ?.id || '',
      postCorrectKey: postQ?.correctKey || '',
      preCorrectCount: 0,
      postCorrectCount: 0,
    };
  });

  for (const item of inputs) {
    if (item.attendanceApproved) approvedAttendanceCount += 1;

    const hasPre =
      item.pre !== null &&
      item.pre !== undefined &&
      typeof item.pre.score === 'number' &&
      Number.isFinite(item.pre.score);
    const hasValidPre = Boolean(hasPre && item.pre && !item.pre.isLate);
    const hasPost =
      item.post !== null &&
      item.post !== undefined &&
      typeof item.post.score === 'number' &&
      Number.isFinite(item.post.score);

    if (hasValidPre) preCount += 1;
    if (hasPost) postCount += 1;

    if (hasPre && item.pre?.isLate) {
      latePreExcludedCount += 1;
      if (hasPost) {
        postOnlyCount += 1;
      }
      continue;
    }

    if (hasValidPre && hasPost && item.pre && item.post) {
      matchedPairsCount += 1;
      const preMax = item.pre.maxScore > 0 ? item.pre.maxScore : 4;
      const postMax = item.post.maxScore > 0 ? item.post.maxScore : 4;
      preSum += item.pre.score;
      postSum += item.post.score;
      prePctSum += (item.pre.score / preMax) * 100;
      postPctSum += (item.post.score / postMax) * 100;

      if (item.post.score > item.pre.score) improvedCount += 1;
      else if (item.post.score < item.pre.score) declinedCount += 1;
      else unchangedCount += 1;

      for (const sp of skillPairs) {
        if (item.pre.answers?.[sp.preId] === sp.preCorrectKey) {
          sp.preCorrectCount += 1;
        }
        if (sp.postId && item.post.answers?.[sp.postId] === sp.postCorrectKey) {
          sp.postCorrectCount += 1;
        }
      }
    } else if (hasValidPre && !hasPost) {
      preOnlyCount += 1;
    } else if (!hasPre && hasPost) {
      postOnlyCount += 1;
    } else {
      noAssessmentCount += 1;
    }
  }

  if (matchedPairsCount === 0) {
    return {
      totalParticipants: inputs.length,
      approvedAttendanceCount,
      preCount,
      postCount,
      matchedPairsCount: 0,
      preOnlyCount,
      postOnlyCount,
      latePreExcludedCount,
      noAssessmentCount,
      hasSufficientData: false,
      preAvgScore: null,
      postAvgScore: null,
      preAvgPercent: null,
      postAvgPercent: null,
      pointDiff: null,
      percentagePointDiff: null,
      improvedCount: 0,
      unchangedCount: 0,
      declinedCount: 0,
      skillBreakdown: skillPairs.map((sp) => ({
        axis: sp.axis,
        axisLabel: sp.axisLabel,
        preCorrectCount: 0,
        postCorrectCount: 0,
        prePercent: null,
        postPercent: null,
        diff: null,
      })),
    };
  }

  // Compute unrounded means first, then round to 2 decimal places
  const rawPreScore = preSum / matchedPairsCount;
  const rawPostScore = postSum / matchedPairsCount;
  const rawPrePct = prePctSum / matchedPairsCount;
  const rawPostPct = postPctSum / matchedPairsCount;

  const preAvgScore = Number(rawPreScore.toFixed(2));
  const postAvgScore = Number(rawPostScore.toFixed(2));
  const preAvgPercent = Number(rawPrePct.toFixed(2));
  const postAvgPercent = Number(rawPostPct.toFixed(2));
  const pointDiff = Number((rawPostScore - rawPreScore).toFixed(2));
  const percentagePointDiff = Number((rawPostPct - rawPrePct).toFixed(2));

  const skillBreakdown: SkillBreakdownItem[] = skillPairs.map((sp) => {
    const rawPre = (sp.preCorrectCount / matchedPairsCount) * 100;
    const rawPost = (sp.postCorrectCount / matchedPairsCount) * 100;
    return {
      axis: sp.axis,
      axisLabel: sp.axisLabel,
      preCorrectCount: sp.preCorrectCount,
      postCorrectCount: sp.postCorrectCount,
      prePercent: Number(rawPre.toFixed(2)),
      postPercent: Number(rawPost.toFixed(2)),
      diff: Number((rawPost - rawPre).toFixed(2)),
    };
  });

  return {
    totalParticipants: inputs.length,
    approvedAttendanceCount,
    preCount,
    postCount,
    matchedPairsCount,
    preOnlyCount,
    postOnlyCount,
    latePreExcludedCount,
    noAssessmentCount,
    hasSufficientData: true,
    preAvgScore,
    postAvgScore,
    preAvgPercent,
    postAvgPercent,
    pointDiff,
    percentagePointDiff,
    improvedCount,
    unchangedCount,
    declinedCount,
    skillBreakdown,
  };
}

export interface CompletionProgress {
  positionIndex: number;
  positionNumber: number;
  totalStages: number;
  completedCount: number;
  completionPercent: number;
  firstUnfinishedStage: WorkshopStage | null;
  isFullyComplete: boolean;
}

/**
 * Tracks current viewing position separately from true completion.
 * Prevents false "100% مكتمل" when viewing station 9/9 with only 2 completed stages (2/9 = 22%).
 */
export function computeCompletionProgress(
  completedStages: WorkshopStage[],
  currentStage: WorkshopStage,
  stages: WorkshopStage[] = STAGE_ORDER
): CompletionProgress {
  const uniqueCompleted = new Set(completedStages.filter((s) => stages.includes(s)));
  const totalStages = stages.length;
  const completedCount = uniqueCompleted.size;
  const completionPercent = totalStages > 0 ? Math.round((completedCount / totalStages) * 100) : 0;
  const positionIndex = Math.max(0, stages.indexOf(currentStage));
  const firstUnfinishedStage = stages.find((s) => !uniqueCompleted.has(s)) || null;

  return {
    positionIndex,
    positionNumber: positionIndex + 1,
    totalStages,
    completedCount,
    completionPercent,
    firstUnfinishedStage,
    isFullyComplete: completedCount === totalStages && totalStages > 0,
  };
}

/**
 * Normalizes Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) and Extended Arabic-Indic digits to Latin ASCII digits.
 * Rejects negative numbers and non-numeric strings.
 */
export function parsePositiveMinutes(raw: string | number): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0 || raw > 240 || !Number.isInteger(raw)) return null;
    return raw;
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const normalized = trimmed
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

  if (!/^\d+$/.test(normalized)) return null;
  const val = Number.parseInt(normalized, 10);
  if (!Number.isFinite(val) || val < 0 || val > 240) return null;
  return val;
}

/**
 * Escapes CSV values safely against formula injection (=, +, -, @) for Excel Arabic compatibility.
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value);
  const needsPrefix = /^[\s]*[=+\-@]|^[\t\r]/.test(str);
  const safe = needsPrefix ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}
