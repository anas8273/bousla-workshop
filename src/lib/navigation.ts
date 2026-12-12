import { STAGE_ORDER } from '../../shared/workshopContent';
import { firstIncomplete, resumeStage } from '../../shared/workshopProgress';
import type { ParticipantBundle, WorkshopStage } from '../../shared/types';

export const lobbyState = { portal: 'lobby' } as const;
export const introState = { portal: 'intro' } as const;

export function portalView(search: string, hash: string, state: unknown, seen: boolean) {
  if (new URLSearchParams(search).get('intro') === 'maram') return 'intro';
  if (hash === '#stations') return 'lobby';
  const view = (state as {portal?: unknown} | null)?.portal;
  if (view === 'intro' || view === 'lobby') return view;
  return seen ? 'lobby' : 'intro';
}

// Only a screen and a non-secret record identifier may enter the browser history.
// In particular, never copy the join form, the recovery link or the certificate data.
export function journeyState(open: boolean, bundle?: ParticipantBundle | null, step?: WorkshopStage) {
  return bundle && step
    ? { skipCurtain: open, workshopStep: step, participantId: bundle.participant.id }
    : { skipCurtain: open };
}

export function journeyStep(state: unknown, bundle: ParticipantBundle, initial: WorkshopStage): WorkshopStage {
  const saved = state as { participantId?: string; workshopStep?: WorkshopStage } | null;
  const requested = saved?.participantId === bundle.participant.id ? saved.workshopStep : undefined;
  const step = requested && STAGE_ORDER.includes(requested) ? requested : initial;
  const { school } = bundle;
  if (step === 'certificate') {
    if (firstIncomplete(bundle)) return resumeStage(bundle);
    if (bundle.certificate) return step;
  }
  if (school.mode === 'live' && STAGE_ORDER.indexOf(step) > STAGE_ORDER.indexOf(school.active_stage)) {
    return school.active_stage;
  }
  return step;
}

export function cleanWorkshopPath(pathname: string, search: string) {
  const params = new URLSearchParams(search);
  params.delete('resume');
  return { pathname, search: params.toString(), hash: '' };
}

export const presenterTabs = ['live', 'roster', 'impact', 'certs', 'proof', 'settings'] as const;
export type PresenterTab = typeof presenterTabs[number];
export function presenterTab(state: unknown): PresenterTab {
  const value = (state as { presenterTab?: PresenterTab } | null)?.presenterTab;
  return value && presenterTabs.includes(value) ? value : 'live';
}
