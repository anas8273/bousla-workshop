export type WorkshopMode = 'open' | 'live';
export type CertPolicy = 'auto' | 'manual';
export type AttendanceStatus = 'pending' | 'confirmed' | 'absent';
export type StationKey = 'goal' | 'priority' | 'time' | 'classroom' | 'week_plan';
export type WorkshopStage =
  | 'warmup'
  | 'pre'
  | 'goal'
  | 'priority'
  | 'time'
  | 'classroom'
  | 'post'
  | 'week_plan'
  | 'certificate';

export interface SchoolConfig {
  id: string;
  slug: string;
  join_code: string;
  workshop_title: string;
  school_name: string;
  presenter_name: string;
  presenter_role: string;
  principal_name: string;
  session_date: string;
  duration_minutes: number;
  logo_url: string;
  mode: WorkshopMode;
  active_stage: WorkshopStage;
  cert_policy: CertPolicy;
  is_demo: number;
  is_active: number;
  created_at?: string;
}

export interface ParticipantRecord {
  id: string;
  school_id: string;
  display_name: string;
  recovery_token: string;
  attendance_status: AttendanceStatus;
  warmup_challenge: string;
  lesson_topic: string;
  grade_level: string;
  created_at: string;
  last_seen_at: string;
}

export interface AssessmentRecord {
  id: string;
  participant_id: string;
  school_id: string;
  attempt_type: 'pre' | 'post' | 'practice';
  question_set_version: string;
  answers_json: string;
  score: number;
  max_score: number;
  is_late: number;
  submitted_at: string;
}

export interface StationProductRecord {
  id: string;
  participant_id: string;
  school_id: string;
  station_key: StationKey;
  data_json: string;
  self_check_json: string;
  ai_feedback: string;
  status: 'draft' | 'saved';
  revision: number;
  updated_at: string;
}

export interface CertificateRecord {
  session_snapshot?: Partial<SchoolConfig>;
  id: string;
  participant_id: string;
  school_id: string;
  verify_code: string;
  recipient_name: string;
  version: number;
  status: 'active' | 'revoked';
  revoke_reason: string;
  issued_at: string;
}

export interface SatisfactionRecord {
  id: string;
  participant_id: string;
  school_id: string;
  rating: number;
  note: string;
  created_at: string;
}

export interface WeeklyFollowupRecord {
  id: string;
  participant_id: string;
  school_id: string;
  applications_count: number;
  observation: string;
  barrier: string;
  next_adjustment: string;
  submitted_at: string;
}

export interface ParticipantBundle {
  serverTimeMs?: number;
  school: SchoolConfig;
  participant: ParticipantRecord;
  assessments: AssessmentRecord[];
  products: Record<StationKey, StationProductRecord | undefined>;
  certificate: CertificateRecord | null;
  certificateWithdrawn?: boolean;
  satisfaction: SatisfactionRecord | null;
  followup: WeeklyFollowupRecord | null;
  followupAvailableOn?: string | null;
  followupDraft?: WeeklyFollowupRecord | null;
}

export interface GoalStationData {
  matchSelectedId: string;
  subjectOrTopic: string;
  gradeLevel: string;
  goalStatement: string;
  studentAction: string;
  evidenceTask: string;
  acceptanceCriterion: string;
}

export interface PriorityStationData {
  buckets: Record<string, 'now' | 'shorten' | 'defer'>;
  keptTask: string;
  deferredTask: string;
  justification: string;
}

export interface TimeSegment {
  id: string;
  label: string;
  minutes: number;
  color: string;
  optional?: boolean;
}

export interface TimeStationData {
  totalDuration: number;
  initialSegments: TimeSegment[];
  adjustedSegments: TimeSegment[];
  emergencyTriggered: boolean;
  adjustmentReason: string;
}

export interface ClassroomStationData {
  selectedOptionId: string;
  spokenSentence: string;
  routineStep1: string;
  routineStep2: string;
  routineStep3: string;
  followUpCue: string;
}

export interface WeekPlanData {
  practice: string;
  scheduleAndCount: string;
  indicator: string;
  baselineNote: string;
  aiRecommendation?: string;
}
