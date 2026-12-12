import { STAGE_ORDER } from './workshopContent';
import type { ParticipantBundle, WorkshopStage } from './types';

type ProgressRecord = Pick<ParticipantBundle, 'participant' | 'assessments'> & {
  products: Partial<ParticipantBundle['products']>;
};

// Issuance is an outcome, never a ninth assignment for the participant.
export const ACTIVITY_STAGES: WorkshopStage[] = STAGE_ORDER.filter(s => s !== 'certificate');

export function getCompletedStages(bundle: ProgressRecord): WorkshopStage[] {
  return ACTIVITY_STAGES.filter(stage => {
    if (stage === 'warmup') return Boolean(bundle.participant.warmup_challenge?.trim());
    if (stage === 'pre' || stage === 'post') return bundle.assessments.some(a => a.attempt_type === stage);
    return stage !== 'certificate' && bundle.products[stage]?.status === 'saved';
  });
}

export function firstIncomplete(bundle: ProgressRecord) {
  const completed = getCompletedStages(bundle);
  return ACTIVITY_STAGES.find(s => !completed.includes(s));
}

export function resumeStage(bundle: ParticipantBundle): WorkshopStage {
  const missing = firstIncomplete(bundle);
  if (!missing && bundle.certificate) return 'certificate';
  const { mode, active_stage } = bundle.school;
  if (mode === 'live' && active_stage !== 'certificate') return active_stage;
  return missing ?? 'certificate';
}

// Some real workshops already have issued attendance records from the previous rules.
// Their owner can fetch the existing files without unlocking the closing stage or requesting a new number.
export function hasPreviousFiles(bundle: ParticipantBundle) {
  const cert = bundle.certificate;
  return Boolean(!bundle.school.is_demo && cert?.status === 'active' &&
    cert.school_id === bundle.school.id && cert.participant_id === bundle.participant.id &&
    firstIncomplete(bundle));
}
