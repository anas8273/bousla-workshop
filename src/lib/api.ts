import type { CertPolicy, ParticipantBundle, SchoolConfig, StationKey, WorkshopMode } from '../../shared/types';

export interface OwnerSchoolRecord extends SchoolConfig {
  presenter_pin: string;
  presenter_email: string;
  participants_count: number;
  certificates_count: number;
  updated_at?: string;
}

export interface OwnerCreateSchoolPayload {
  slug?: string;
  join_code?: string;
  workshop_title?: string;
  school_name: string;
  presenter_name: string;
  presenter_role?: string;
  presenter_email?: string;
  principal_name?: string;
  session_date?: string;
  duration_minutes?: number;
  presenter_pin?: string;
  mode?: WorkshopMode;
  cert_policy?: CertPolicy;
  is_active?: number | boolean;
}

export interface OwnerUpdateSchoolPayload {
  workshop_title?: string;
  school_name?: string;
  presenter_name?: string;
  presenter_role?: string;
  presenter_email?: string;
  principal_name?: string;
  session_date?: string;
  duration_minutes?: number;
  presenter_pin?: string;
  mode?: WorkshopMode;
  cert_policy?: CertPolicy;
  is_active?: number | boolean;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options?.body == null ? {} : { 'Content-Type': 'application/json' }),
      ...(options?.headers || {}),
    },
  });
  if (!res.headers.get('content-type')?.includes('application/json')) {
    throw new Error('تعذّر الوصول إلى خدمة الورشة. تحققي من الاتصال وحاولي مجددًا.');
  }
  const data = await res.json();
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || 'حدث خطأ في الاتصال بالخادم.') as Error & {
      status?: number;
      data?: unknown;
    };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

function participantRequest<T>(token: string, suffix: string, init: RequestInit = {}) {
  return requestJson<T>(`/api/participant/me${suffix}`, {
    ...init,
    headers: { 'x-participant-token': token, ...init.headers },
  });
}

export const api = {
  getAuthConfig() {
    return requestJson<{ googleEnabled: boolean; googleClientId: string }>('/api/auth/config');
  },

  joinWithGoogle(slugOrCode: string, credential: string) {
    return requestJson<ParticipantBundle>(`/api/schools/${encodeURIComponent(slugOrCode)}/join-google`, {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
  },

  presenterGoogleLogin(slug: string, credential: string) {
    return requestJson<{ ok: boolean; pin: string; email: string }>(
      `/api/auth/google-presenter/${encodeURIComponent(slug)}`,
      {
        method: 'POST',
        body: JSON.stringify({ credential }),
      }
    );
  },

  ownerGoogleLogin(credential: string) {
    return requestJson<{ ok: boolean; token: string; email: string; name: string; picture: string }>(
      '/api/auth/google-owner',
      {
        method: 'POST',
        body: JSON.stringify({ credential }),
      }
    );
  },

  ownerMe(token: string) {
    return requestJson<{ ok: boolean; email: string }>('/api/owner/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  getSchool(slugOrCode: string) {
    return requestJson<{ school: SchoolConfig }>(`/api/schools/${encodeURIComponent(slugOrCode)}`);
  },

  joinWorkshop(slugOrCode: string, payload: { displayName: string; lessonTopic?: string; gradeLevel?: string }) {
    return requestJson<ParticipantBundle>(`/api/schools/${encodeURIComponent(slugOrCode)}/join`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getParticipant(token: string) {
    return participantRequest<ParticipantBundle>(token, ``);
  },

  updateProfile(
    token: string,
    payload: { displayName?: string; warmupChallenge?: string; lessonTopic?: string; gradeLevel?: string }
  ) {
    return participantRequest<ParticipantBundle>(token, `/profile`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  submitAssessment(token: string, payload: { attemptType: 'pre' | 'post' | 'practice'; answers: Record<string, string> }) {
    return participantRequest<{
      alreadySubmitted: boolean;
      score?: number;
      maxScore?: number;
      isLate?: boolean;
      bundle: ParticipantBundle;
    }>(token, `/assessment`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  saveStation(
    token: string,
    stationKey: StationKey,
    payload: { data: unknown; expectedRevision?: number; selfCheck?: unknown; aiFeedback?: string; status?: 'draft' | 'saved' }
  ) {
    return participantRequest<{ ok: boolean; bundle: ParticipantBundle }>(
      token, `/station/${stationKey}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  submitSatisfaction(token: string, payload: { rating: number; note?: string }) {
    return participantRequest<{ ok: boolean; bundle: ParticipantBundle }>(
      token, `/satisfaction`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  submitFollowup(
    token: string,
    payload: { applicationsCount: number; observation: string; barrier?: string; nextAdjustment?: string }
  ) {
    return participantRequest<{ ok: boolean; bundle: ParticipantBundle }>(
      token, `/followup`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  requestCertificate(token: string) {
    return participantRequest<{ certificate: ParticipantBundle['certificate']; bundle: ParticipantBundle }>(
      token, `/certificate`,
      { method: 'POST' }
    );
  },

  verifyCertificate(code: string) {
    return requestJson<{
      valid: boolean;
      type?: 'attendance' | 'execution_proof';
      certificate: {
        verify_code: string;
        recipient_name: string;
        version: number;
        status: string;
        revoke_reason: string;
        issued_at: string;
        workshop_title: string;
        school_name: string;
        presenter_name: string;
        presenter_role: string;
        principal_name: string;
        session_date: string;
        duration_minutes: number;
        approved_attendance_count?: number;
        is_demo: number;
      };
    }>(`/api/verify/${encodeURIComponent(code)}`);
  },

  aiRefine(payload: { station: 'goal' | 'classroom'; text: string; context?: string }) {
    return requestJson<{ source: string; feedback: string; suggestion: string }>('/api/ai/refine', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  aiPlanSummary(payload: {
    teacherName?: string;
    lessonTopic?: string;
    goal?: string;
    priority?: string;
    timeReason?: string;
    routine?: string;
    weekPractice?: string;
  }) {
    return requestJson<{ source: string; recommendation: string }>('/api/ai/plan-summary', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  aiImpactSummary(payload: {
    schoolName: string;
    presenterName: string;
    principalName?: string;
    totalParticipants: number;
    matchedPairsCount: number;
    preAvgPercent: number | null;
    postAvgPercent: number | null;
    percentagePointDiff: number | null;
    satisfactionAvg: number | null;
  }) {
    return requestJson<{ source: string; summary: string }>('/api/ai/impact-summary', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  aiAsk(payload: { question: string; stage?: string }) {
    return requestJson<{ source: string; answer: string }>('/api/ai/ask', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getProjectorData(slug: string) {
    return requestJson<{
      school: SchoolConfig;
      stats: {
        totalJoined: number;
        preCompleted: number;
        postCompleted: number;
        challengeCounts: Record<string, number>;
        stationCounts: Record<string, number>;
      };
    }>(`/api/projector/${encodeURIComponent(slug)}`);
  },

  // Presenter API
  presenterDemoLogin(slug: string) {
    return requestJson<{ ok: boolean; sessionToken: string; school: SchoolConfig }>(
      `/api/presenter/${encodeURIComponent(slug)}/demo-session`,
      { method: 'POST' }
    );
  },

  async exportPresenterCsv(slug: string, pin: string, delimiter: 'comma' | 'semicolon' = 'comma',
    scope: 'report' | 'certificates' = 'report') {
    const query = scope === 'certificates' ? `?scope=certificates&delimiter=${delimiter}`
      : delimiter === 'semicolon' ? '?delimiter=semicolon' : '';
    const res = await fetch(`/api/presenter/${encodeURIComponent(slug)}/export.csv${query}`, {
      headers: { 'x-presenter-pin': pin },
      cache: 'no-store',
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { error?: string };
      throw new Error(body.error || 'تعذر تنزيل سجل الجلسة.');
    }
    if (scope === 'certificates' && res.headers.get('X-Bousla-Export') !== 'certificates') {
      throw new Error('تعذّر تأكيد نوع الكشف. حدّثي الصفحة وحاولي مجددًا.');
    }
    return res.blob();
  },

  getPresenterOverview(slug: string, pin: string) {
    return requestJson<any>(`/api/presenter/${encodeURIComponent(slug)}/overview`, {
      headers: { 'x-presenter-pin': pin },
    });
  },

  updatePresenterSettings(slug: string, pin: string, payload: Record<string, unknown>) {
    return requestJson<{ ok: boolean; school: SchoolConfig }>(
      `/api/presenter/${encodeURIComponent(slug)}/settings`,
      {
        method: 'PATCH',
        headers: { 'x-presenter-pin': pin },
        body: JSON.stringify(payload),
      }
    );
  },

  updatePresenterParticipant(
    slug: string,
    pin: string,
    participantId: string,
    payload: { attendanceStatus?: 'pending' | 'confirmed' | 'absent'; displayName?: string; issueCertificate?: boolean }
  ) {
    return requestJson<{ ok: boolean }>(
      `/api/presenter/${encodeURIComponent(slug)}/participants/${encodeURIComponent(participantId)}`,
      {
        method: 'PATCH',
        headers: { 'x-presenter-pin': pin },
        body: JSON.stringify(payload),
      }
    );
  },

  addPresenterParticipant(
    slug: string,
    pin: string,
    payload: { displayName: string; attendanceStatus?: 'pending' | 'confirmed' | 'absent' }
  ) {
    return requestJson<{ ok: boolean; id: string; recoveryToken: string }>(
      `/api/presenter/${encodeURIComponent(slug)}/participants`,
      {
        method: 'POST',
        headers: { 'x-presenter-pin': pin },
        body: JSON.stringify(payload),
      }
    );
  },

  deletePresenterParticipant(slug: string, pin: string, participantId: string) {
    return requestJson<{ ok: boolean; deletedId: string }>(
      `/api/presenter/${encodeURIComponent(slug)}/participants/${encodeURIComponent(participantId)}`,
      {
        method: 'DELETE',
        headers: { 'x-presenter-pin': pin },
      }
    );
  },

  bulkConfirmAttendance(slug: string, pin: string) {
    return requestJson<{ ok: boolean; updatedCount: number }>(
      `/api/presenter/${encodeURIComponent(slug)}/bulk-attendance`,
      {
        method: 'POST',
        headers: { 'x-presenter-pin': pin },
      }
    );
  },

  bulkIssueCertificates(slug: string, pin: string) {
    return requestJson<{ ok: boolean; issuedCount: number }>(
      `/api/presenter/${encodeURIComponent(slug)}/bulk-certificates`,
      {
        method: 'POST',
        headers: { 'x-presenter-pin': pin },
      }
    );
  },

  revokeCertificate(slug: string, pin: string, certId: string, payload: { reason?: string; reissue?: boolean }) {
    return requestJson<{ ok: boolean; revokedId: string; reissuedCode: string | null }>(
      `/api/presenter/${encodeURIComponent(slug)}/certificates/${encodeURIComponent(certId)}/revoke`,
      {
        method: 'POST',
        headers: { 'x-presenter-pin': pin },
        body: JSON.stringify(payload),
      }
    );
  },

  issueExecutionProof(slug: string, pin: string) {
    return requestJson<{ ok: boolean; executionProof: any }>(
      `/api/presenter/${encodeURIComponent(slug)}/execution-proof`,
      {
        method: 'POST',
        headers: { 'x-presenter-pin': pin },
      }
    );
  },

  // Owner API (Strict Bearer token from /api/auth/google-owner)
  ownerGetSchools(token: string) {
    return requestJson<{ schools: OwnerSchoolRecord[] }>('/api/owner/schools', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  ownerCreateSchool(token: string, payload: OwnerCreateSchoolPayload) {
    return requestJson<{ ok: boolean; school: OwnerSchoolRecord }>('/api/owner/schools', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  },

  ownerUpdateSchool(token: string, id: string, payload: OwnerUpdateSchoolPayload) {
    return requestJson<{ ok: boolean; school: OwnerSchoolRecord }>(
      `/api/owner/schools/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      }
    );
  },

  ownerDeleteSchool(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/owner/schools/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};
