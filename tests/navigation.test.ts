import { afterEach, describe, expect, it, vi } from 'vitest';
import { readTabSession, saveTabSession, clearTabSession } from '../src/lib/tabSession';
import { writeDraftField, readDraft, clearDraft, isTemporaryDraft } from '../src/lib/workshopDraft';
import { portalView, journeyState, journeyStep, cleanWorkshopPath, presenterTab, introState, lobbyState, presenterTabs } from '../src/lib/navigation';
import type { ParticipantBundle } from '../shared/types';

function record(complete = false) {
  return {
    participant: { id: 'teacher1', recovery_token: 'private', warmup_challenge: 'time' },
    school: { mode: 'open', active_stage: 'warmup' },
    assessments: complete ? [{ attempt_type: 'pre' }, { attempt_type: 'post' }] : [],
    products: complete ? Object.fromEntries(['goal','priority','time','classroom','week_plan'].map(k => [k,{ status:'saved' }])) : {},
  } as unknown as ParticipantBundle;
}

describe('navigation between the public and school entrances', () => {
  it('shows the welcome to a new visitor, and the lobby for a returning visitor', () => {
    expect(portalView('', '', null, false)).toBe('intro');
    expect(portalView('', '', null, true)).toBe('lobby');
  });
  it('respects the home link even without storage, and allows a replay from the lobby', () => {
    expect(portalView('', '', lobbyState, false)).toBe('lobby');
    expect(portalView('', '', introState, true)).toBe('intro');
  });
  it('keeps both existing public shortcuts usable', () => {
    expect(portalView('', '#stations', null, false)).toBe('lobby');
    expect(portalView('?intro=maram', '#stations', null, true)).toBe('intro');
  });
  it('cleans the private return address without dropping unrelated parameters', () => {
    expect(cleanWorkshopPath('/s/alpha','?from=teacher&resume=secret&resume=again')).toEqual({
      pathname: '/s/alpha', search: 'from=teacher', hash: '',
    });
  });
  it('never copies credentials or form fields into the history', () => {
    expect(journeyState(false, record(), 'goal')).toEqual({
      skipCurtain: false, workshopStep: 'goal', participantId: 'teacher1',
    });
    expect(journeyState(true)).toEqual({ skipCurtain:true });
  });
  it('restores the exact current activity on returning from the school opening', () => {
    const b=record();
    expect(journeyStep(journeyState(false,b,'time'),b,'pre')).toBe('time');
    expect(journeyStep(journeyState(true,b,'time'),b,'pre')).toBe('time');
  });
  it('ignores history from a different participant or an obsolete step', () => {
    const b=record();
    expect(journeyStep({participantId:'teacher2',workshopStep:'time'},b,'pre')).toBe('pre');
    expect(journeyStep({participantId:'teacher1',workshopStep:'unknown'},b,'pre')).toBe('pre');
  });
  it('cannot reveal the certificate through browser history with unfinished activities', () => {
    const b=record();
    expect(journeyStep(journeyState(true,b,'certificate'),b,'warmup')).toBe('pre');
    expect(journeyStep({},b,'certificate')).toBe('pre');
  });
  it('respects a trainer who has not opened the next step', () => {
    const b=record(true);
    b.school.mode='live';
    b.school.active_stage='pre';
    expect(journeyStep(journeyState(true,b,'certificate'),b,'warmup')).toBe('pre');
    expect(journeyStep(journeyState(true,b,'time'),b,'pre')).toBe('pre');
    b.school.active_stage='certificate';
    expect(journeyStep(journeyState(true,b,'certificate'),b,'pre')).toBe('certificate');
  });
  it('retains access to existing issued files when the workshop restarts', () => {
    const b=record(true);
    b.school.mode='live';
    b.certificate = { id:'existing' } as NonNullable<ParticipantBundle['certificate']>;
    expect(journeyStep(journeyState(true,b,'certificate'),b,'pre')).toBe('certificate');
  });
  it('restores all six trainer sections and falls back to the first for invalid data', () => {
    for (const tab of presenterTabs) expect(presenterTab({presenterTab:tab})).toBe(tab);
    expect(presenterTab({presenterTab:'missing'})).toBe('live');
    expect(presenterTab(null)).toBe('live');
  });
});


describe('returning from the opening with blocked local storage', () => {
  const key = 'participant1_pre';
  afterEach(() => {
    clearDraft(key);
    vi.unstubAllGlobals();
  });
  it('keeps temporary responses scoped to the participant and the current station', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(writeDraftField(key, 3, 'answer', 'a')).toBe(false);
    expect(writeDraftField(key, 4, 'note', 'b')).toBe(false);
    expect(readDraft(key)).toEqual({revision:3, fields:{answer:'a', note:'b'}});
    expect(isTemporaryDraft(key)).toBe(true);
    expect(readDraft('participant2_pre')).toBeUndefined();
    expect(readDraft('participant1_post')).toBeUndefined();
    clearDraft(key);
    expect(readDraft(key)).toBeUndefined();
  });
  it('merges unsaved edits if storage becomes available again', () => {
    const store = new Map<string,string>();
    vi.stubGlobal('localStorage', store);
    writeDraftField(key, 1, 'choice', 'x');
    vi.stubGlobal('localStorage', { getItem: store.get.bind(store), setItem: store.set.bind(store), removeItem: store.delete.bind(store) });
    expect(writeDraftField(key, 3, 'note', 'draft')).toBe(true);
    expect(isTemporaryDraft(key)).toBe(false);
    expect(readDraft(key)).toEqual({ revision:1, fields:{choice:'x', note:'draft'} });
    clearDraft(key);
    expect(store.has(key)).toBe(false);
  });
});

describe('opening protected screens in a restricted browser', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('keeps the sign-in page accessible and never persists the staff session across tabs', () => {
    const localWrite = vi.fn();
    vi.stubGlobal('localStorage', {setItem:localWrite});
    vi.stubGlobal('sessionStorage', undefined);
    expect(readTabSession('test')).toBeNull();
    expect(() => saveTabSession('test', 'example')).toThrow(/حفظ جلسة الدخول/);
    expect(() => clearTabSession('test')).not.toThrow();
    expect(localWrite).not.toHaveBeenCalled();
  });
  it('reads the existing tab session and clears it on sign out', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', { getItem:store.get.bind(store), setItem:store.set.bind(store), removeItem:store.delete.bind(store) });
    saveTabSession('test','example');
    expect(readTabSession('test')).toBe('example');
    clearTabSession('test');
    expect(store.size).toBe(0);
  });
});
