import { readTabSession, saveTabSession, clearTabSession } from '../lib/tabSession';
import { HomeLink } from '../components/HomeLink';
import { durationLabel } from '../../shared/durationLabel';
import { parsePositiveMinutes } from '../../shared/analytics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  PauseCircle,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  api,
  type OwnerCreateSchoolPayload,
  type OwnerSchoolRecord,
  type OwnerUpdateSchoolPayload,
} from '../lib/api';
import type { CertPolicy, WorkshopMode } from '../../shared/types';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { PublicPlatformFooter } from '../components/PublicPlatformFooter';
import { soundEngine } from '../lib/sound';

const OWNER_TOKEN_KEY = 'bousla_owner_token';
const OWNER_PROFILE_KEY = 'bousla_owner_profile';

interface OwnerProfile {
  email: string;
  name?: string;
  picture?: string;
}

interface CreateFormState {
  school_name: string;
  presenter_name: string;
  presenter_role: string;
  presenter_email: string;
  principal_name: string;
  slug: string;
  join_code: string;
  presenter_pin: string;
  session_date: string;
  duration_minutes: number | string;
}

interface EditFormState {
  school_name: string;
  presenter_name: string;
  presenter_role: string;
  presenter_email: string;
  principal_name: string;
  session_date: string;
  duration_minutes: number | string;
  presenter_pin: string;
  cert_policy: CertPolicy;
  mode: WorkshopMode;
  is_active: boolean;
}

const INITIAL_CREATE_FORM: CreateFormState = {
  school_name: '',
  presenter_name: '',
  presenter_role: 'إعداد وتقديم',
  presenter_email: '',
  principal_name: '',
  slug: '',
  join_code: '',
  presenter_pin: '',
  session_date: '',
  duration_minutes: 45,
};

function generateRandomSlug(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `school-${suffix}`;
}

function generateRandomJoinCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  let code = '';
  for (let i = 0; i < 3; i += 1) {
    code += letters[Math.floor(Math.random() * letters.length)];
  }
  for (let i = 0; i < 3; i += 1) {
    code += digits[Math.floor(Math.random() * digits.length)];
  }
  return code;
}

function isProtectedSchool(school: OwnerSchoolRecord): boolean {
  return Boolean(school.is_demo) || school.slug === 'demo' || school.slug === 'taif-21';
}

function readStoredProfile(): OwnerProfile | null {
  try {
    const raw = readTabSession(OWNER_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OwnerProfile;
    return parsed?.email ? parsed : null;
  } catch {
    return null;
  }
}

export const OwnerDashboard: React.FC = () => {
  const [token, setToken] = useState<string>(() => readTabSession(OWNER_TOKEN_KEY) || '');
  const [ownerProfile, setOwnerProfile] = useState<OwnerProfile | null>(() => readStoredProfile());
  const [schools, setSchools] = useState<OwnerSchoolRecord[] | null>(null);
  const [validatingSession, setValidatingSession] = useState<boolean>(() => Boolean(readTabSession(OWNER_TOKEN_KEY)));
  const [refreshing, setRefreshing] = useState(false);
  const [authError, setAuthError] = useState('');

  // Filters & Toast
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'info' } | null>(null);

  // Create School Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState<CreateFormState>(INITIAL_CREATE_FORM);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Edit School Modal
  const [editingSchool, setEditingSchool] = useState<OwnerSchoolRecord | null>(null);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  // Delete Confirm Modal
  const [deletingSchool, setDeletingSchool] = useState<OwnerSchoolRecord | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const showToastMessage = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const requestNumber = useRef(0);
  const clearSession = useCallback((errorMessage = '') => {
    requestNumber.current += 1;
    clearTabSession(OWNER_TOKEN_KEY);
    clearTabSession(OWNER_PROFILE_KEY);
    clearTabSession('bousla_owner_pin');
    setToken('');
    setOwnerProfile(null);
    setSchools(null);
    setAuthError(errorMessage);
  }, []);

  const loadSchools = useCallback(
    async (activeToken: string, isInitial = false) => {
      const id = ++requestNumber.current;
      if (isInitial) {
        setValidatingSession(true);
      } else {
        setRefreshing(true);
      }
      setAuthError('');
      try {
        const res = await api.ownerGetSchools(activeToken);
        if (id !== requestNumber.current) return;
        setSchools(res.schools || []);
        saveTabSession(OWNER_TOKEN_KEY, activeToken);
        setToken(activeToken);
      } catch (err: any) {
        if (id !== requestNumber.current) return;
        const status = err?.status;
        if (status === 401 || status === 403) {
          clearSession(err?.message || 'انتهت صلاحية الجلسة أو الحساب غير مخوّل للدخول.');
        } else {
          setAuthError(err?.message || 'تعذر تحميل بيانات المدارس من الخادم.');
          if (isInitial) {
            setSchools(null);
          }
        }
      } finally {
        setValidatingSession(false);
        setRefreshing(false);
      }
    },
    [clearSession]
  );

  // Validate existing session token on mount
  useEffect(() => {
    clearTabSession('bousla_owner_pin');
    const savedToken = readTabSession(OWNER_TOKEN_KEY);
    if (savedToken) {
      void loadSchools(savedToken, true);
    } else {
      setValidatingSession(false);
    }
  }, [loadSchools]);

  const modalOpen = Boolean(showCreateModal || editingSchool || deletingSchool);
  useEffect(() => {
    if (!modalOpen) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.querySelector<HTMLElement>('[aria-modal="true"]');
    if (!dialog) return;
    const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)'));
    (dialog.querySelector<HTMLInputElement>('input') || controls()[0])?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = controls();
      if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault(); items.at(-1)?.focus();
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault(); items[0]?.focus();
      }
    };
    dialog.addEventListener('keydown', trap);
    return () => { dialog.removeEventListener('keydown', trap); previous?.focus(); };
  }, [modalOpen]);

  // Escape key closes open modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deletingSchool && !deletingBusy) {
        setDeletingSchool(null);
        setDeleteError('');
      } else if (editingSchool && !savingEdit) {
        setEditingSchool(null);
        setEditForm(null);
        setEditError('');
      } else if (showCreateModal && !creating) {
        setShowCreateModal(false);
        setCreateError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showCreateModal, creating, editingSchool, savingEdit, deletingSchool, deletingBusy]);

  const handleGoogleLogin = async (credential: string) => {
    setAuthError('');
    const res = await api.ownerGoogleLogin(credential);
    if (!res.ok || !res.token) {
      throw new Error('تعذر إصدار جلسة المالك. يرجى المحاولة مرة أخرى.');
    }
    const profile: OwnerProfile = {
      email: res.email,
      name: res.name,
      picture: res.picture,
    };
    saveTabSession(OWNER_TOKEN_KEY, res.token);
    saveTabSession(OWNER_PROFILE_KEY, JSON.stringify(profile));
    setOwnerProfile(profile);
    await loadSchools(res.token, false);
    soundEngine.playSuccess();
  };

  const handleLogout = () => {
    clearSession('');
  };

  const copyText = (key: string, text: string, label?: string) => {
    if (!navigator.clipboard) { showToastMessage('النسخ غير متاح في هذا المتصفح.', 'info'); return; }
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        if (label) showToastMessage(label, 'info');
        window.setTimeout(() => {
          setCopiedKey((current) => (current === key ? '' : current));
        }, 2200);
      })
      .catch(() => {
        showToastMessage('تعذر النسخ التلقائي — يرجى النسخ يدويًا.', 'info');
      });
  };

  const openCreateModal = () => {
    setCreateForm(INITIAL_CREATE_FORM);
    setCreateError('');
    setShowCreateModal(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;

    const schoolName = createForm.school_name.trim();
    const presenterName = createForm.presenter_name.trim();
    const presenterEmail = createForm.presenter_email.trim();
    const duration = parsePositiveMinutes(createForm.duration_minutes);

    if (!schoolName) {
      setCreateError('يرجى إدخال اسم المدرسة.');
      return;
    }
    if (!presenterName) {
      setCreateError('يرجى إدخال اسم المدرّبة.');
      return;
    }
    if (presenterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(presenterEmail)) {
      setCreateError('صيغة بريد المدرّبة غير صحيحة.');
      return;
    }
    if (duration === null || duration < 1) {
      setCreateError('مدة الورشة يجب أن تكون بين 1 و240 دقيقة.');
      return;
    }

    setCreating(true);
    setCreateError('');
    try {
      const payload: OwnerCreateSchoolPayload = {
        school_name: schoolName,
        presenter_name: presenterName,
        presenter_role: createForm.presenter_role.trim() || 'إعداد وتقديم',
        presenter_email: presenterEmail,
        principal_name: createForm.principal_name.trim(),
        slug: createForm.slug.trim().toLowerCase() || undefined,
        join_code: createForm.join_code.trim().toUpperCase() || undefined,
        presenter_pin: createForm.presenter_pin.trim() || undefined,
        session_date: createForm.session_date.trim(),
        duration_minutes: duration,
      };
      await api.ownerCreateSchool(token, payload);
      soundEngine.playSuccess();
      setShowCreateModal(false);
      setCreateForm(INITIAL_CREATE_FORM);
      await loadSchools(token, false);
      showToastMessage(`تم إنشاء نسخة "${schoolName}" بنجاح.`, 'success');
    } catch (err: any) {
      setCreateError(err?.message || 'تعذر إنشاء المدرسة. يرجى مراجعة الحقول والمحاولة مجددًا.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (school: OwnerSchoolRecord) => {
    setEditingSchool(school);
    setEditForm({
      school_name: school.school_name || '',
      presenter_name: school.presenter_name || '',
      presenter_role: school.presenter_role || 'إعداد وتقديم',
      presenter_email: school.presenter_email || '',
      principal_name: school.principal_name || '',
      session_date: school.session_date || '',
      duration_minutes: school.duration_minutes ?? '',
      presenter_pin: school.presenter_pin || '',
      cert_policy: school.cert_policy || 'manual',
      mode: school.mode || 'open',
      is_active: Boolean(school.is_active),
    });
    setEditError('');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingSchool || !editForm) return;

    const schoolName = editForm.school_name.trim();
    const presenterName = editForm.presenter_name.trim();
    const presenterEmail = editForm.presenter_email.trim();
    const duration = parsePositiveMinutes(editForm.duration_minutes);

    if (!schoolName) {
      setEditError('اسم المدرسة مطلوب.');
      return;
    }
    if (!presenterName) {
      setEditError('اسم المدرّبة مطلوب.');
      return;
    }
    if (presenterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(presenterEmail)) {
      setEditError('صيغة بريد المدرّبة غير صحيحة.');
      return;
    }
    if (duration === null || duration < 1) {
      setEditError('مدة الورشة يجب أن تكون بين 1 و240 دقيقة.');
      return;
    }

    setSavingEdit(true);
    setEditError('');
    try {
      const payload: OwnerUpdateSchoolPayload = {
        school_name: schoolName,
        presenter_name: presenterName,
        presenter_role: editForm.presenter_role.trim() || 'إعداد وتقديم',
        presenter_email: presenterEmail,
        principal_name: editForm.principal_name.trim(),
        session_date: editForm.session_date.trim(),
        duration_minutes: duration,
        presenter_pin: editForm.presenter_pin.trim() || undefined,
        cert_policy: editForm.cert_policy,
        mode: editForm.mode,
        is_active: editForm.is_active ? 1 : 0,
      };
      await api.ownerUpdateSchool(token, editingSchool.id, payload);
      soundEngine.playSuccess();
      setEditingSchool(null);
      setEditForm(null);
      await loadSchools(token, false);
      showToastMessage(`تم تحديث بيانات "${schoolName}" بنجاح.`, 'success');
    } catch (err: any) {
      setEditError(err?.message || 'تعذر حفظ التعديلات. يرجى المحاولة مرة أخرى.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!token || !deletingSchool) return;
    setDeletingBusy(true);
    setDeleteError('');
    try {
      const deletedName = deletingSchool.school_name;
      await api.ownerDeleteSchool(token, deletingSchool.id);
      setDeletingSchool(null);
      await loadSchools(token, false);
      showToastMessage(`تم حذف نسخة "${deletedName}".`, 'info');
    } catch (err: any) {
      setDeleteError(err?.message || 'تعذر حذف المدرسة.');
    } finally {
      setDeletingBusy(false);
    }
  };

  const filteredSchools = useMemo(() => {
    if (!schools) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter((s) => {
      return (
        (s.school_name || '').toLowerCase().includes(q) ||
        (s.presenter_name || '').toLowerCase().includes(q) ||
        (s.join_code || '').toLowerCase().includes(q) ||
        (s.slug || '').toLowerCase().includes(q) ||
        (s.presenter_email || '').toLowerCase().includes(q)
      );
    });
  }, [schools, searchQuery]);

  // 1) Session Validation Loading Screen
  if (validatingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="studio-card w-full max-w-md rounded-3xl p-8 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#2553EB]">
            <RefreshCw className="h-7 w-7 animate-spin" />
          </div>
          <h1 className="text-lg font-bold text-[#0F1D4A]">جارٍ التحقق من جلسة المالك...</h1>
          <p className="text-xs text-[#526591]">يتم فحص توقيع الجلسة الآمن وتحميل قائمة المدارس.</p>
        </div>
      </div>
    );
  }

  // 2) Strict Google-Only Owner Login Gate
  if (!schools) {
    return (
      <div className="min-h-screen flex flex-col">
        <div className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="studio-card w-full max-w-md rounded-3xl p-8 sm:p-9 space-y-6 text-center relative overflow-hidden">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-gradient-to-l from-[#2553EB] via-[#0D9488] to-[#0F1D4A]" />

          <HomeLink aria-label="شعار الإدارة، العودة إلى الصفحة الرئيسية" className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0F1D4A] to-[#2553EB] text-white shadow-lg shadow-[#0F1D4A]/20">
            <ShieldCheck className="h-8 w-8" />
          </HomeLink>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF3FF] px-3 py-1 text-[11px] font-bold text-[#2553EB]">
              <Shield className="h-3.5 w-3.5" />
              إدارة نسخ الورشة
            </span>
            <h1 className="text-2xl font-bold text-[#0F1D4A]">لوحة المالك والإدارة</h1>
            <p className="text-sm leading-relaxed text-[#526591]">
              إدارة النسخ المدرسية المعزولة، صلاحيات المدرّبات، وتقارير المشاركات والشهادات الموثّقة.
            </p>
          </div>

          <div className="rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF]/90 p-5 space-y-4">
            <GoogleSignInButton
              showSetupHintIfMissing={true}
              label="الدخول محصور بحساب المالك الموثّق عبر Google فقط"
              onCredential={handleGoogleLogin}
            />
            {authError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                {authError}
              </div>
            )}
          </div>

          <div className="pt-1 flex items-center justify-center">
            <HomeLink
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-[#4B5D8A] underline underline-offset-4 hover:text-[#2553EB] transition-colors"
            >
              <span>العودة إلى الصفحة الرئيسية</span>
            </HomeLink>
          </div>
          </div>
        </div>
        <PublicPlatformFooter />
      </div>
    );
  }

  // 3) Authenticated Owner SaaS Admin Panel
  const totalSchools = schools.length;
  const activeSchoolsCount = schools.filter((s) => Boolean(s.is_active)).length;
  const totalParticipants = schools.reduce((acc, s) => acc + (s.participants_count || 0), 0);
  const totalCertificates = schools.reduce((acc, s) => acc + (s.certificates_count || 0), 0);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Sticky Sunlit Pearl Header */}
      <header className="sticky top-0 z-40 border-b border-[#DCE5F2] bg-white/88 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <HomeLink aria-label="شعار الإدارة، العودة إلى الصفحة الرئيسية" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0F1D4A] to-[#2553EB] text-white shadow-md shadow-[#0F1D4A]/15">
              <Shield className="h-5 w-5" />
            </HomeLink>
            <div className="min-w-0 break-words">
              <h1 className="text-base sm:text-lg font-bold text-[#0F1D4A]">لوحة المالك — إدارة النسخ والمدارس</h1>
              <p className="text-xs text-[#526591]">
                {ownerProfile?.email ? `جلسة موثّقة: ${ownerProfile.email}` : 'إدارة المدارس والجلسات'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <HomeLink
              className="inline-flex min-h-11 items-center rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2 text-xs font-bold text-[#4B5D8A] hover:border-[#2553EB] hover:text-[#2553EB] transition-colors"
            >
              الرئيسية
            </HomeLink>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 px-4">
          <div
            className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-xl ${
              toast.tone === 'success' ? 'bg-[#0F1D4A]' : 'bg-[#2553EB]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      <main className="mx-auto w-full flex-1 max-w-6xl px-4 pt-6 pb-10 space-y-6">
        {/* Global KPI Strip */}
        <section className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <div className="studio-card rounded-2xl p-5 flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#526591]">إجمالي المدارس</span>
              <p className="mt-1 text-3xl font-bold text-[#0F1D4A]">{totalSchools}</p>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#2553EB]">
              <Building2 className="h-5 w-5" />
            </span>
          </div>

          <div className="studio-card rounded-2xl p-5 flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#526591]">المدارس النشطة</span>
              <p className="mt-1 text-3xl font-bold text-emerald-600">{activeSchoolsCount}</p>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </span>
          </div>

          <div className="studio-card rounded-2xl p-5 flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#526591]">إجمالي المشاركات</span>
              <p className="mt-1 text-3xl font-bold text-[#2553EB]">{totalParticipants}</p>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#2553EB]">
              <Users className="h-5 w-5" />
            </span>
          </div>

          <div className="studio-card rounded-2xl p-5 flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#526591]">الشهادات السارية</span>
              <p className="mt-1 text-3xl font-bold text-[#0D9488]">{totalCertificates}</p>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-[#0D9488]">
              <Award className="h-5 w-5" />
            </span>
          </div>
        </section>

        {/* Search & Primary Actions Toolbar */}
        <section className="studio-card rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C90B8]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم المدرسة، اسم المدرّبة، أو رمز الدخول السريع..."
              className="luxury-input w-full rounded-xl py-2.5 pr-10 pl-9 text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="مسح البحث"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7C90B8] hover:text-[#0F1D4A]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadSchools(token, false)}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#4B5D8A] hover:border-[#2553EB] hover:text-[#2553EB] disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2553EB] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-[#2553EB]/20 hover:bg-[#1D44C8] transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة مدرسة جديدة</span>
            </button>
          </div>
        </section>

        {authError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
            {authError}
          </div>
        )}

        {/* Schools List */}
        {filteredSchools.length === 0 ? (
          <div className="studio-card rounded-3xl p-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#2553EB]">
              <Building2 className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-[#0F1D4A]">
              {searchQuery ? 'لا توجد نتائج مطابقة للبحث' : 'لا توجد مدارس مسجلة بعد'}
            </h2>
            <p className="text-xs text-[#526591]">
              {searchQuery
                ? 'جرّب البحث بكلمة أخرى أو امسح حقل البحث لعرض جميع النسخ.'
                : 'ابدأ بإضافة أول مدرسة لإنشاء نسخة معزولة بروابطها وأكوادها.'}
            </p>
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="inline-flex items-center gap-1 rounded-xl border border-[#DCE5F2] bg-white px-4 py-2 text-xs font-bold text-[#2553EB] hover:bg-[#F8FBFF]"
              >
                مسح البحث
              </button>
            )}
          </div>
        ) : (
          <section className="grid gap-4">
            {filteredSchools.map((s) => {
              const teacherLink = `${window.location.origin}/s/${s.slug}`;
              const presenterLink = `${window.location.origin}/presenter/${s.slug}`;
              const isActive = Boolean(s.is_active);
              const isProtected = isProtectedSchool(s);
              const whatsappInvite = [
                `🌿 *دعوة حضور ورشة تدريبية*`,
                `📌 *الورشة:* ${s.workshop_title || 'البوصلة التربوية لإدارة الصف'}`,
                `🏫 *المدرسة:* ${s.school_name}`,
                `👩‍🏫 *${s.presenter_role || 'إعداد وتقديم'}:* أ. ${s.presenter_name}`,
                s.session_date ? `📅 *التاريخ:* ${s.session_date}` : '',
                `🔗 *رابط الدخول المباشر للمعلمات:*`,
                teacherLink,
                `🔑 *رمز الدخول السريع:* ${s.join_code}`,
              ]
                .filter(Boolean)
                .join('\n');

              const presenterCreds = [
                `لوحة المدرّبة — ${s.school_name}`,
                `الرابط: ${presenterLink}`,
                `الرمز السري (PIN): ${s.presenter_pin}`,
                s.presenter_email ? `بريد الدخول عبر Google: ${s.presenter_email}` : '',
              ]
                .filter(Boolean)
                .join('\n');

              return (
                <article
                  key={s.id}
                  className={`studio-card studio-card-hover rounded-3xl p-5 sm:p-6 space-y-4 ${
                    !isActive ? 'opacity-85 border-slate-200' : ''
                  }`}
                >
                  {/* Top Info Row */}
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EBF3FF] text-[#2553EB] shrink-0">
                          <Building2 className="h-4.5 w-4.5" />
                        </span>
                        <h3 className="text-base sm:text-lg font-bold text-[#0F1D4A]">{s.school_name}</h3>

                        {/* Active / Paused Badge */}
                        {isActive ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            نشطة
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                            <PauseCircle className="h-3 w-3" />
                            متوقفة مؤقتًا
                          </span>
                        )}

                        {Boolean(s.is_demo) && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                            نموذج معاينة
                          </span>
                        )}

                        <span className="rounded-lg bg-[#EBF3FF] px-2.5 py-0.5 font-mono text-xs font-bold text-[#2553EB]">
                          {s.join_code}
                        </span>
                        <span className="rounded-lg bg-[#F1F5F9] px-2 py-0.5 font-mono text-[11px] text-[#526591]">
                          /s/{s.slug}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#526591]">
                        <span>
                          {s.presenter_role || 'إعداد وتقديم'}:{' '}
                          <strong className="text-[#0F1D4A]">أ. {s.presenter_name}</strong>
                        </span>
                        {s.principal_name && (
                          <span>
                            المديرة: <strong className="text-[#0F1D4A]">أ. {s.principal_name}</strong>
                          </span>
                        )}
                        {s.presenter_email && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#2553EB]">
                            <Mail className="h-3.5 w-3.5" />
                            {s.presenter_email}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <KeyRound className="h-3.5 w-3.5 text-[#7C90B8]" />
                          PIN: <strong className="font-mono text-[#0F1D4A]">{s.presenter_pin}</strong>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-[#526591]">
                        {s.session_date && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-[#7C90B8]" />
                            {s.session_date}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#7C90B8]" />
                          {durationLabel(s.duration_minutes)}
                        </span>
                        <span>الوضع: {s.mode === 'live' ? 'مباشر متزامن' : 'مفتوح'}</span>
                        <span>الشهادات: {s.cert_policy === 'manual' ? 'اعتماد يدوي' : 'إصدار تلقائي'}</span>
                      </div>
                    </div>

                    {/* Per-School Metrics Pill */}
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] px-3.5 py-2 text-center min-w-[84px]">
                        <span className="block text-[10px] font-bold text-[#526591]">المشاركات</span>
                        <span className="text-lg font-bold text-[#2553EB]">{s.participants_count || 0}</span>
                      </div>
                      <div className="rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] px-3.5 py-2 text-center min-w-[84px]">
                        <span className="block text-[10px] font-bold text-[#526591]">الشهادات</span>
                        <span className="text-lg font-bold text-[#0D9488]">{s.certificates_count || 0}</span>
                      </div>
                    </div>
                  </div>

                  {/* Per-School Actions Bar */}
                  <div className="pt-3 border-t border-[#E6EEF8] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(`t-${s.id}`, teacherLink, 'تم نسخ رابط المعلمات')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-3 py-2 text-xs font-bold text-[#0F1D4A] hover:border-[#2553EB] hover:text-[#2553EB] transition-colors"
                      >
                        {copiedKey === `t-${s.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>رابط المعلمات</span>
                      </button>

                      <Link
                        to={`/s/${s.slug}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#EBF3FF] px-3 py-2 text-xs font-bold text-[#2553EB] hover:bg-[#2553EB] hover:text-white transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>فتح الورشة</span>
                      </Link>

                      <Link
                        to={`/presenter/${s.slug}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-3 py-2 text-xs font-bold text-white hover:bg-[#0F766E] transition-colors"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>لوحة المدرّبة</span>
                      </Link>

                      <button
                        type="button"
                        onClick={() => copyText(`p-${s.id}`, presenterCreds, 'تم نسخ بيانات دخول المدرّبة')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-3 py-2 text-xs font-bold text-[#4B5D8A] hover:border-[#2553EB] hover:text-[#2553EB] transition-colors"
                      >
                        {copiedKey === `p-${s.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <KeyRound className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === `p-${s.id}` ? 'نُسخت البيانات' : 'نسخ بيانات المدرّبة'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => copyText(`w-${s.id}`, whatsappInvite, 'تم نسخ رسالة دعوة واتساب الجاهزة')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 transition-colors"
                      >
                        {copiedKey === `w-${s.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <MessageCircle className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedKey === `w-${s.id}` ? 'نُسخت الدعوة' : 'نسخ دعوة واتساب'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(s)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-[#F8FBFF] px-3 py-2 text-xs font-bold text-[#0F1D4A] hover:border-[#2553EB] hover:text-[#2553EB] transition-colors"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>تعديل</span>
                      </button>

                      <button
                        type="button"
                        disabled={isProtected}
                        onClick={() => {
                          setDeletingSchool(s);
                          setDeleteError('');
                        }}
                        title={isProtected ? 'لا يمكن حذف النسخ الأساسية المحمية' : 'حذف المدرسة'}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      {/* Add New School Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D4A]/45 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => {
            if (!creating) setShowCreateModal(false);
          }}
        >
          <form
            role="dialog" aria-modal="true" aria-label="إنشاء نسخة ورشة"
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="studio-card w-full max-w-2xl rounded-3xl p-6 sm:p-7 space-y-5 my-auto"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E6EEF8] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF3FF] text-[#2553EB]">
                  <Plus className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-[#0F1D4A]">إضافة مدرسة / نسخة جديدة</h2>
                  <p className="text-xs text-[#526591]">لكل لقاء رابط وسجل حضور مستقلان. عند تكرار الورشة، أنشئي نسخة جديدة للقاء التالي.</p>
                </div>
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => setShowCreateModal(false)}
                aria-label="إغلاق النافذة" className="flex h-9 w-9 items-center justify-center rounded-xl text-[#526591] hover:bg-[#F1F5F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="create-school-name" className="block text-xs font-bold text-[#526591]">اسم المدرسة *</label>
                <input
                  id="create-school-name" required
                  type="text"
                  value={createForm.school_name}
                  onChange={(e) => setCreateForm({ ...createForm, school_name: e.target.value })}
                  placeholder="مثال: الابتدائية الرابعة عشرة بالرياض"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="create-presenter-name" className="block text-xs font-bold text-[#526591]">اسم المدرّبة *</label>
                <input
                  id="create-presenter-name" required
                  type="text"
                  value={createForm.presenter_name}
                  onChange={(e) => setCreateForm({ ...createForm, presenter_name: e.target.value })}
                  placeholder="مثال: نورة العتيبي"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="create-presenter-role" className="block text-xs font-bold text-[#526591]">صفة المدرّبة</label>
                <input
                  id="create-presenter-role" type="text"
                  value={createForm.presenter_role}
                  onChange={(e) => setCreateForm({ ...createForm, presenter_role: e.target.value })}
                  placeholder="إعداد وتقديم"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="create-presenter-email" className="block text-xs font-bold text-[#526591]">بريد المدرّبة للدخول بحساب Google</label>
                <input
                  id="create-presenter-email" type="email"
                  dir="ltr"
                  value={createForm.presenter_email}
                  onChange={(e) => setCreateForm({ ...createForm, presenter_email: e.target.value })}
                  placeholder="presenter@gmail.com"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm font-mono text-left"
                />
              </div>

              <div>
                <label htmlFor="create-principal-name" className="block text-xs font-bold text-[#526591]">اسم مديرة المدرسة</label>
                <input
                  id="create-principal-name" type="text"
                  value={createForm.principal_name}
                  onChange={(e) => setCreateForm({ ...createForm, principal_name: e.target.value })}
                  placeholder="اختياري (يظهر في الشهادة)"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-[#526591]" htmlFor="create-slug">الرابط المختصر</label>
                  <button
                    type="button"
                    onClick={() => setCreateForm({ ...createForm, slug: generateRandomSlug() })}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2553EB] hover:underline"
                  >
                    <Wand2 className="h-3 w-3" />
                    توليد تلقائي
                  </button>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  id="create-slug" value={createForm.slug}
                  onChange={(e) => setCreateForm({ ...createForm, slug: e.target.value })}
                  placeholder="riyadh-14"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm font-mono text-left"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-[#526591]" htmlFor="create-join-code">رمز الدخول السريع</label>
                  <button
                    type="button"
                    onClick={() => setCreateForm({ ...createForm, join_code: generateRandomJoinCode() })}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2553EB] hover:underline"
                  >
                    <Wand2 className="h-3 w-3" />
                    توليد تلقائي
                  </button>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  id="create-join-code" value={createForm.join_code}
                  onChange={(e) => setCreateForm({ ...createForm, join_code: e.target.value.toUpperCase() })}
                  placeholder="RYD14"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase text-left"
                />
              </div>

              <div>
                <label htmlFor="create-presenter-pin" className="block text-xs font-bold text-[#526591]">رمز لوحة المدرّبة</label>
                <p id="pin-help" className="mt-1 text-xs text-[#526591]">يُولّد رمز خاص عند ترك الحقل فارغًا.</p>
                <input
                  id="create-presenter-pin" type="text" minLength={6} maxLength={64} autoComplete="off"
                  dir="ltr"
                  value={createForm.presenter_pin}
                  onChange={(e) => setCreateForm({ ...createForm, presenter_pin: e.target.value })}
                  aria-describedby="pin-help"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm font-mono text-left"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="create-session-date" className="block text-xs font-bold text-[#526591]">تاريخ الجلسة</label>
                  <input
                    id="create-session-date" type="date"
                    value={createForm.session_date}
                    onChange={(e) => setCreateForm({ ...createForm, session_date: e.target.value })}
                    className="luxury-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="create-duration-minutes" className="block text-xs font-bold text-[#526591]">المدة (دقيقة)</label>
                  <input
                    id="create-duration-minutes" type="text" required inputMode="numeric" dir="ltr"
                    value={createForm.duration_minutes}
                    onChange={(e) =>
                      setCreateForm({ ...createForm, duration_minutes: e.target.value })
                    }
                    className="luxury-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm font-mono"
                  />
                </div>
              </div>
            </div>

            {createError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                {createError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6EEF8]">
              <button
                type="button"
                disabled={creating}
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl border border-[#DCE5F2] bg-white px-4 py-2.5 text-xs font-bold text-[#526591] hover:bg-[#F8FBFF]"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2553EB] px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-[#2553EB]/20 hover:bg-[#1D44C8] disabled:opacity-60"
              >
                {creating && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                <span>{creating ? 'جارٍ إنشاء النسخة...' : 'حفظ وإنشاء المدرسة'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Existing School Modal */}
      {editingSchool && editForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D4A]/45 backdrop-blur-sm p-4 overflow-y-auto"
          onClick={() => {
            if (!savingEdit) {
              setEditingSchool(null);
              setEditForm(null);
            }
          }}
        >
          <form
            role="dialog" aria-modal="true" aria-label="تعديل نسخة الورشة"
            onSubmit={handleEditSubmit}
            onClick={(e) => e.stopPropagation()}
            className="studio-card w-full max-w-2xl rounded-3xl p-6 sm:p-7 space-y-5 my-auto"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E6EEF8] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF3FF] text-[#2553EB]">
                  <Edit3 className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-[#0F1D4A]">تعديل بيانات المدرسة</h2>
                  <p className="text-xs font-mono text-[#526591]">
                    /s/{editingSchool.slug} • {editingSchool.join_code}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditingSchool(null);
                  setEditForm(null);
                }}
                aria-label="إغلاق النافذة" className="flex h-9 w-9 items-center justify-center rounded-xl text-[#526591] hover:bg-[#F1F5F9]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="edit-school-name" className="block text-xs font-bold text-[#526591]">اسم المدرسة *</label>
                <input
                  id="edit-school-name" required
                  type="text"
                  value={editForm.school_name}
                  onChange={(e) => setEditForm({ ...editForm, school_name: e.target.value })}
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-presenter-name" className="block text-xs font-bold text-[#526591]">اسم المدرّبة *</label>
                <input
                  id="edit-presenter-name" required
                  type="text"
                  value={editForm.presenter_name}
                  onChange={(e) => setEditForm({ ...editForm, presenter_name: e.target.value })}
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-presenter-role" className="block text-xs font-bold text-[#526591]">صفة المدرّبة</label>
                <input
                  id="edit-presenter-role" type="text"
                  value={editForm.presenter_role}
                  onChange={(e) => setEditForm({ ...editForm, presenter_role: e.target.value })}
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-presenter-email" className="block text-xs font-bold text-[#526591]">بريد المدرّبة</label>
                <input
                  id="edit-presenter-email" type="email"
                  dir="ltr"
                  value={editForm.presenter_email}
                  onChange={(e) => setEditForm({ ...editForm, presenter_email: e.target.value })}
                  placeholder="presenter@gmail.com"
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm font-mono text-left"
                />
              </div>

              <div>
                <label htmlFor="edit-principal-name" className="block text-xs font-bold text-[#526591]">اسم مديرة المدرسة</label>
                <input
                  id="edit-principal-name" type="text"
                  value={editForm.principal_name}
                  onChange={(e) => setEditForm({ ...editForm, principal_name: e.target.value })}
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-session-date" className="block text-xs font-bold text-[#526591]">تاريخ الجلسة</label>
                <input
                  id="edit-session-date" type="date"
                  value={editForm.session_date}
                  onChange={(e) => setEditForm({ ...editForm, session_date: e.target.value })}
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-duration-minutes" className="block text-xs font-bold text-[#526591]">المدة (دقيقة)</label>
                  <input
                    id="edit-duration-minutes" type="text" required inputMode="numeric" dir="ltr"
                    value={editForm.duration_minutes}
                    onChange={(e) =>
                      setEditForm({ ...editForm, duration_minutes: e.target.value })
                    }
                    className="luxury-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="edit-presenter-pin" className="block text-xs font-bold text-[#526591]">رمز المدرّبة PIN</label>
                  <input
                    id="edit-presenter-pin" type="text" minLength={6} maxLength={64} autoComplete="off"
                    dir="ltr"
                    value={editForm.presenter_pin}
                    onChange={(e) => setEditForm({ ...editForm, presenter_pin: e.target.value })}
                    className="luxury-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm font-mono text-left"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-cert-policy" className="block text-xs font-bold text-[#526591]">سياسة إصدار الشهادات</label>
                <select
                  id="edit-cert-policy" value={editForm.cert_policy}
                  onChange={(e) => setEditForm({ ...editForm, cert_policy: e.target.value as CertPolicy })}
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                >
                  <option value="auto">إصدار ذاتي بعد اعتماد الحضور</option>
                  <option value="manual">اعتماد يدوي من المدرّبة</option>
                </select>
              </div>

              <div>
                <label htmlFor="edit-mode" className="block text-xs font-bold text-[#526591]">وضع تشغيل الورشة</label>
                <select
                  id="edit-mode" value={editForm.mode}
                  onChange={(e) => setEditForm({ ...editForm, mode: e.target.value as WorkshopMode })}
                  className="luxury-input mt-1 w-full rounded-xl px-3.5 py-2.5 text-sm"
                >
                  <option value="open">مفتوح (تنقل حر بين المحطات)</option>
                  <option value="live">مباشر متزامن (بإشراف المدرّبة)</option>
                </select>
              </div>

              <div className="sm:col-span-2 flex items-center justify-between rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-[#0F1D4A]">حالة تفعيل النسخة المدرسية</p>
                  <p className="text-[11px] text-[#526591]">
                    عند الإيقاف المؤقت لا يمكن للمعلمات الدخول للورشة حتى إعادة التفعيل.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch" aria-label="تفعيل النسخة المدرسية"
                  aria-checked={editForm.is_active}
                  onClick={() => setEditForm({ ...editForm, is_active: !editForm.is_active })}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                    editForm.is_active ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      editForm.is_active ? '-translate-x-6' : '-translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {editError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                {editError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E6EEF8]">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditingSchool(null);
                  setEditForm(null);
                }}
                className="rounded-xl border border-[#DCE5F2] bg-white px-4 py-2.5 text-xs font-bold text-[#526591] hover:bg-[#F8FBFF]"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2553EB] px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-[#2553EB]/20 hover:bg-[#1D44C8] disabled:opacity-60"
              >
                {savingEdit && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                <span>{savingEdit ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingSchool && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D4A]/45 backdrop-blur-sm p-4"
          onClick={() => {
            if (!deletingBusy) setDeletingSchool(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="alertdialog" aria-modal="true" aria-label="تأكيد حذف المدرسة"
            className="studio-card w-full max-w-md rounded-3xl p-6 space-y-4 text-center"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
              <Trash2 className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[#0F1D4A]">تأكيد حذف المدرسة</h2>
              <p className="text-xs leading-relaxed text-[#526591]">
                هل أنت متأكد من حذف نسخة <strong className="text-[#0F1D4A]">{deletingSchool.school_name}</strong>؟ سيتم
                حذف بيانات هذه النسخة بشكل نهائي ولا يمكن التراجع عن ذلك.
              </p>
            </div>
            {deleteError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => setDeletingSchool(null)}
                className="rounded-xl border border-[#DCE5F2] bg-white px-5 py-2.5 text-xs font-bold text-[#526591] hover:bg-[#F8FBFF]"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deletingBusy && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                <span>{deletingBusy ? 'جارٍ الحذف...' : 'نعم، احذف النسخة'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <PublicPlatformFooter />
    </div>
  );
};
