import { describe, it, expect } from 'vitest';
import {
  computeCompletionProgress,
  computePairedImpact,
  parsePositiveMinutes,
  sanitizeCsvCell,
} from '../shared/analytics';
import {
  POST_ASSESSMENT_QUESTIONS,
  PRE_ASSESSMENT_QUESTIONS,
  STAGE_ORDER,
} from '../shared/workshopContent';
import {
  extractRefineResult,
  getGeminiApiKeys,
  isQuotaOrRateLimitError,
  parseJsonLoose,
} from '../worker/routes/ai';

describe('Bousla Impact Measurement & Analytics Rules', () => {
  it('computes paired-only pre/post comparison accurately (2/4 -> 3/4 = +25 percentage points)', () => {
    const res = computePairedImpact([
      {
        participantId: 'p1',
        pre: { score: 2, maxScore: 4, isLate: false, answers: {} },
        post: { score: 3, maxScore: 4, answers: {} },
      },
    ]);
    expect(res.hasSufficientData).toBe(true);
    expect(res.matchedPairsCount).toBe(1);
    expect(res.preAvgPercent).toBe(50);
    expect(res.postAvgPercent).toBe(75);
    expect(res.percentagePointDiff).toBe(25);
    expect(res.improvedCount).toBe(1);
  });

  it('excludes late pre-test and post-only/pre-only from paired average without converting missing to zero', () => {
    const res = computePairedImpact([
      {
        participantId: 'p-late',
        pre: { score: 4, maxScore: 4, isLate: true, answers: {} },
        post: { score: 4, maxScore: 4, answers: {} },
      },
      {
        participantId: 'p-post-only',
        pre: null,
        post: { score: 3, maxScore: 4, answers: {} },
      },
      {
        participantId: 'p-pre-only',
        pre: { score: 1, maxScore: 4, isLate: false, answers: {} },
        post: null,
      },
    ]);
    expect(res.hasSufficientData).toBe(false);
    expect(res.matchedPairsCount).toBe(0);
    expect(res.latePreExcludedCount).toBe(1);
    expect(res.postOnlyCount).toBe(2);
    expect(res.preOnlyCount).toBe(1);
    expect(res.preAvgScore).toBeNull();
  });

  it('preserves score declines honestly without clamping to zero', () => {
    const res = computePairedImpact([
      {
        participantId: 'p-decline',
        pre: { score: 3, maxScore: 4, isLate: false, answers: {} },
        post: { score: 2, maxScore: 4, answers: {} },
      },
    ]);
    expect(res.percentagePointDiff).toBe(-25);
    expect(res.declinedCount).toBe(1);
  });

  it('accepts Arabic-Indic & Latin digits and rejects negative/non-numeric time values', () => {
    expect(parsePositiveMinutes('٤٥')).toBe(45);
    expect(parsePositiveMinutes('12')).toBe(12);
    expect(parsePositiveMinutes('٠')).toBe(0);
    expect(parsePositiveMinutes('-5')).toBeNull();
    expect(parsePositiveMinutes('abc')).toBeNull();
  });

  it('sanitizes Excel formula injection in CSV export while preserving Arabic text', () => {
    expect(sanitizeCsvCell('=SUM(A1:A5)')).toBe('"\'=SUM(A1:A5)"');
    expect(sanitizeCsvCell('+cmd|/C calc')).toBe('"\'+cmd|/C calc"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@HYPERLINK("http://x")')).toBe('"\'@HYPERLINK(""http://x"")"');
    expect(sanitizeCsvCell('أ. نجود عيضة المالكي')).toBe('"أ. نجود عيضة المالكي"');
  });

  it('passes Section 13.5 exact 5-participant impact fixture (Phase 1 & Phase 2 late post-test)', () => {
    // Phase 1:
    // P1: pre 2/4, post 4/4, approved
    // P2: pre 3/4, post 2/4, approved
    // P3: pre 4/4, post missing, approved
    // P4: pre missing, post 0/4 (zero is a real score!), approved
    // P5: pre missing, post missing, unapproved
    const phase1 = computePairedImpact([
      {
        participantId: 'P1',
        attendanceApproved: true,
        pre: { score: 2, maxScore: 4, isLate: false, answers: {} },
        post: { score: 4, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P2',
        attendanceApproved: true,
        pre: { score: 3, maxScore: 4, isLate: false, answers: {} },
        post: { score: 2, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P3',
        attendanceApproved: true,
        pre: { score: 4, maxScore: 4, isLate: false, answers: {} },
        post: null,
      },
      {
        participantId: 'P4',
        attendanceApproved: true,
        pre: null,
        post: { score: 0, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P5',
        attendanceApproved: false,
        pre: null,
        post: null,
      },
    ]);

    expect(phase1.totalParticipants).toBe(5);
    expect(phase1.approvedAttendanceCount).toBe(4);
    expect(phase1.preCount).toBe(3);
    expect(phase1.postCount).toBe(3); // includes P4's 0/4
    expect(phase1.matchedPairsCount).toBe(2);
    expect(phase1.preAvgPercent).toBe(62.5);
    expect(phase1.postAvgPercent).toBe(75);
    expect(phase1.percentagePointDiff).toBe(12.5);
    expect(phase1.improvedCount).toBe(1);
    expect(phase1.declinedCount).toBe(1);
    expect(phase1.unchangedCount).toBe(0);

    // Phase 2: P3 later submits post 4/4
    const phase2 = computePairedImpact([
      {
        participantId: 'P1',
        attendanceApproved: true,
        pre: { score: 2, maxScore: 4, isLate: false, answers: {} },
        post: { score: 4, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P2',
        attendanceApproved: true,
        pre: { score: 3, maxScore: 4, isLate: false, answers: {} },
        post: { score: 2, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P3',
        attendanceApproved: true,
        pre: { score: 4, maxScore: 4, isLate: false, answers: {} },
        post: { score: 4, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P4',
        attendanceApproved: true,
        pre: null,
        post: { score: 0, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P5',
        attendanceApproved: false,
        pre: null,
        post: null,
      },
    ]);

    expect(phase2.postCount).toBe(4);
    expect(phase2.matchedPairsCount).toBe(3);
    expect(phase2.preAvgPercent).toBe(75);
    expect(phase2.postAvgPercent).toBe(83.33);
    expect(phase2.percentagePointDiff).toBe(8.33);
    expect(phase2.improvedCount).toBe(1);
    expect(phase2.declinedCount).toBe(1);
    expect(phase2.unchangedCount).toBe(1);
  });

  it('passes Section 13.4 completion invariant: viewing station 9/9 with 2 completed is 22%, NOT 100%', () => {
    const progress = computeCompletionProgress(['warmup', 'pre'], 'certificate', STAGE_ORDER);
    expect(progress.positionNumber).toBe(9);
    expect(progress.totalStages).toBe(9);
    expect(progress.completedCount).toBe(2);
    expect(progress.completionPercent).toBe(22);
    expect(progress.isFullyComplete).toBe(false);
    expect(progress.firstUnfinishedStage).toBe('goal');

    // Only when all 9 are completed does it reach 100%
    const full = computeCompletionProgress([...STAGE_ORDER], 'certificate', STAGE_ORDER);
    expect(full.completionPercent).toBe(100);
    expect(full.isFullyComplete).toBe(true);
    expect(full.firstUnfinishedStage).toBeNull();
  });

  it('rejects numeric minutes > 240, decimals, and NaN consistently with string bounds', () => {
    expect(parsePositiveMinutes(240)).toBe(240);
    expect(parsePositiveMinutes(241)).toBeNull();
    expect(parsePositiveMinutes(999)).toBeNull();
    expect(parsePositiveMinutes(45.5)).toBeNull();
    expect(parsePositiveMinutes(Number.NaN)).toBeNull();
    expect(parsePositiveMinutes('٢٤١')).toBeNull();
    expect(parsePositiveMinutes('۶۰')).toBe(60);
  });

  it('ignores NaN scores in paired impact computation without poisoning averages', () => {
    const res = computePairedImpact([
      {
        participantId: 'p-valid',
        attendanceApproved: true,
        pre: { score: 2, maxScore: 4, isLate: false, answers: {} },
        post: { score: 4, maxScore: 4, answers: {} },
      },
      {
        participantId: 'p-nan',
        attendanceApproved: false,
        pre: { score: Number.NaN, maxScore: 4, isLate: false, answers: {} },
        post: { score: 3, maxScore: 4, answers: {} },
      },
    ]);
    expect(res.matchedPairsCount).toBe(1);
    expect(res.preAvgPercent).toBe(50);
    expect(res.postAvgPercent).toBe(100);
    expect(res.approvedAttendanceCount).toBe(1);
  });

  it('sanitizes leading-whitespace formula injection in CSV cells', () => {
    expect(sanitizeCsvCell('  =SUM(A1:A5)')).toBe('"\'  =SUM(A1:A5)"');
    expect(sanitizeCsvCell('\t+1+1')).toBe('"\'\t+1+1"');
  });

  it('orders Gemini fallback keys cleanly and detects 429 / RESOURCE_EXHAUSTED errors', () => {
    const keys = getGeminiApiKeys({
      GEMINI_API_KEY: '  AIzaKeyPrimary123456  ',
      GEMINI_API_KEY_2: 'AIzaKeyBackupTwo12345',
      GEMINI_API_KEY_3: 'AIzaKeyPrimary123456',
    });
    expect(keys).toEqual(['AIzaKeyPrimary123456', 'AIzaKeyBackupTwo12345']);

    expect(isQuotaOrRateLimitError({ status: 429 })).toBe(true);
    expect(isQuotaOrRateLimitError(new Error('RESOURCE_EXHAUSTED: quota exceeded'))).toBe(true);
    expect(isQuotaOrRateLimitError(new Error('Invalid argument'))).toBe(false);
  });

  it('parses loose LLM JSON and labeled Arabic refine outputs reliably', () => {
    const fenced = '```json\n{"feedback": "ملاحظة جيدة جدًا",\n"suggestion": "أن تصنّف الطالبة الأمثلة خلال دقيقتين.",}\n```';
    expect(parseJsonLoose<{ feedback: string; suggestion: string }>(fenced)).toEqual({
      feedback: 'ملاحظة جيدة جدًا',
      suggestion: 'أن تصنّف الطالبة الأمثلة خلال دقيقتين.',
    });

    const labeled = `**الملاحظة:** صياغة جيدة كبداية وتحتاج فعلًا قابلًا للملاحظة.\n**المقترح:** أن تستخرج الطالبة الفكرة الرئيسة وتكتب دليلًا من النص في بطاقة خروج.`;
    expect(extractRefineResult(labeled)).toEqual({
      feedback: 'صياغة جيدة كبداية وتحتاج فعلًا قابلًا للملاحظة.',
      suggestion: 'أن تستخرج الطالبة الفكرة الرئيسة وتكتب دليلًا من النص في بطاقة خروج.',
    });

    const arabicKeys = '{"الملاحظة": "الهدف يحتاج دليل تحقق فردي.", "الصياغة المقترحة": "أن تحل الطالبة مسألتين مستقلتين خلال ٣ دقائق."}';
    expect(extractRefineResult(arabicKeys)).toEqual({
      feedback: 'الهدف يحتاج دليل تحقق فردي.',
      suggestion: 'أن تحل الطالبة مسألتين مستقلتين خلال ٣ دقائق.',
    });

    expect(extractRefineResult('')).toBeNull();
  });

  it('excludes a 6th participant with late pre=2 and post=4 from paired impact (+12.5 unchanged)', () => {
    const res = computePairedImpact([
      {
        participantId: 'P1',
        attendanceApproved: true,
        pre: { score: 2, maxScore: 4, isLate: false, answers: {} },
        post: { score: 4, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P2',
        attendanceApproved: true,
        pre: { score: 3, maxScore: 4, isLate: false, answers: {} },
        post: { score: 2, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P3',
        attendanceApproved: true,
        pre: { score: 4, maxScore: 4, isLate: false, answers: {} },
        post: null,
      },
      {
        participantId: 'P4',
        attendanceApproved: true,
        pre: null,
        post: { score: 0, maxScore: 4, answers: {} },
      },
      {
        participantId: 'P5',
        attendanceApproved: false,
        pre: null,
        post: null,
      },
      {
        participantId: 'P6-late',
        attendanceApproved: true,
        pre: { score: 2, maxScore: 4, isLate: true, answers: {} },
        post: { score: 4, maxScore: 4, answers: {} },
      },
    ]);

    expect(res.totalParticipants).toBe(6);
    expect(res.matchedPairsCount).toBe(2);
    expect(res.latePreExcludedCount).toBe(1);
    expect(res.preAvgPercent).toBe(62.5);
    expect(res.postAvgPercent).toBe(75);
    expect(res.percentagePointDiff).toBe(12.5);
  });

  it('computes pre=0 to post=2 honestly as +50 percentage points', () => {
    const res = computePairedImpact([
      {
        participantId: 'P-zero-to-two',
        attendanceApproved: true,
        pre: { score: 0, maxScore: 4, isLate: false, answers: { A1: 'ب', A3: 'أ', A5: 'أ', A7: 'أ' } },
        post: { score: 2, maxScore: 4, answers: { B1: 'د', B3: 'ج', B5: 'أ', B7: 'ب' } },
      },
    ]);

    expect(res.hasSufficientData).toBe(true);
    expect(res.matchedPairsCount).toBe(1);
    expect(res.preAvgPercent).toBe(0);
    expect(res.postAvgPercent).toBe(50);
    expect(res.percentagePointDiff).toBe(50);
    expect(res.improvedCount).toBe(1);
  });

  it('computes per-skill pre/post skillBreakdown on valid matched pairs only', () => {
    // Correct keys: Pre (A1='أ', A3='ب', A5='ج', A7='د') | Post (B1='د', B3='ج', B5='ب', B7='أ')
    const res = computePairedImpact([
      {
        participantId: 'P1',
        pre: { score: 2, maxScore: 4, isLate: false, answers: { A1: 'أ', A3: 'ب', A5: 'أ', A7: 'أ' } },
        post: { score: 4, maxScore: 4, answers: { B1: 'د', B3: 'ج', B5: 'ب', B7: 'أ' } },
      },
      {
        participantId: 'P2',
        pre: { score: 2, maxScore: 4, isLate: false, answers: { A1: 'ب', A3: 'ب', A5: 'ج', A7: 'أ' } },
        post: { score: 2, maxScore: 4, answers: { B1: 'د', B3: 'أ', B5: 'ب', B7: 'ب' } },
      },
      {
        // Late pre must be excluded from skillBreakdown
        participantId: 'P3-late',
        pre: { score: 4, maxScore: 4, isLate: true, answers: { A1: 'أ', A3: 'ب', A5: 'ج', A7: 'د' } },
        post: { score: 4, maxScore: 4, answers: { B1: 'د', B3: 'ج', B5: 'ب', B7: 'أ' } },
      },
    ]);

    expect(res.matchedPairsCount).toBe(2);
    expect(res.skillBreakdown).toHaveLength(4);

    const byAxis = Object.fromEntries(res.skillBreakdown.map((s) => [s.axis, s]));
    // goal: pre 1/2 (50%), post 2/2 (100%), diff +50
    expect(byAxis.goal).toMatchObject({ preCorrectCount: 1, postCorrectCount: 2, prePercent: 50, postPercent: 100, diff: 50 });
    // priority: pre 2/2 (100%), post 1/2 (50%), diff -50
    expect(byAxis.priority).toMatchObject({ preCorrectCount: 2, postCorrectCount: 1, prePercent: 100, postPercent: 50, diff: -50 });
    // time: pre 1/2 (50%), post 2/2 (100%), diff +50
    expect(byAxis.time).toMatchObject({ preCorrectCount: 1, postCorrectCount: 2, prePercent: 50, postPercent: 100, diff: 50 });
    // classroom: pre 0/2 (0%), post 1/2 (50%), diff +50
    expect(byAxis.classroom).toMatchObject({ preCorrectCount: 0, postCorrectCount: 1, prePercent: 0, postPercent: 50, diff: 50 });
  });

  it('verifies every time-plan option in A5 and B5 sums to exactly 45 minutes and only the correctKey satisfies all constraints', () => {
    const a5 = PRE_ASSESSMENT_QUESTIONS.find((q) => q.id === 'A5');
    const b5 = POST_ASSESSMENT_QUESTIONS.find((q) => q.id === 'B5');
    expect(a5?.tableData?.rows).toHaveLength(4);
    expect(b5?.tableData?.rows).toHaveLength(4);

    const parseRow = (row: string[]) =>
      row.slice(1).map((cell) => {
        const val = parsePositiveMinutes(cell);
        expect(val).not.toBeNull();
        return val as number;
      });

    // A5 constraints: total 45, independent >= 12 (idx 3), assessment >= 5 (idx 4), transitions >= 3 (idx 5), buffer >= 3 (idx 6)
    const a5PassingKeys: string[] = [];
    for (const row of a5!.tableData!.rows) {
      const nums = parseRow(row);
      expect(nums.reduce((acc, n) => acc + n, 0)).toBe(45);
      if (nums[3] >= 12 && nums[4] >= 5 && nums[5] >= 3 && nums[6] >= 3) {
        a5PassingKeys.push(row[0]);
      }
    }
    expect(a5PassingKeys).toEqual([a5!.correctKey]);

    // B5 constraints: total 45, modeling <= 10 (idx 1), practice >= 20 (idx 2), assessment >= 6 (idx 3), transitions >= 3 (idx 4)
    const b5PassingKeys: string[] = [];
    for (const row of b5!.tableData!.rows) {
      const nums = parseRow(row);
      expect(nums.reduce((acc, n) => acc + n, 0)).toBe(45);
      if (nums[1] <= 10 && nums[2] >= 20 && nums[3] >= 6 && nums[4] >= 3) {
        b5PassingKeys.push(row[0]);
      }
    }
    expect(b5PassingKeys).toEqual([b5!.correctKey]);
  });
});
