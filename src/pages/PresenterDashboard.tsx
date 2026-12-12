import { readTabSession, saveTabSession, clearTabSession } from '../lib/tabSession';
import { presenterTab, type PresenterTab as TabKey } from '../lib/navigation';
import { HomeLink } from '../components/HomeLink';
import { parsePositiveMinutes } from '../../shared/analytics';
import { certificateDateError, validDate } from '../../shared/certificates';
import { CertificateRoster, SessionNotice } from '../components/CertificateRoster';
import { durationLabel } from '../../shared/durationLabel';
import { CertificateListDownload } from '../components/CertificateListDownload';
import { IssuedCertificate } from '../components/IssuedCertificate';
import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { toPng } from 'html-to-image';
import {
  Radio,
  Users,
  BarChart3,
  Award,
  Settings,
  ExternalLink,
  Copy,
  Check,
  Download,
  Printer,
  Sparkles,
  RefreshCw,
  Lock,
  Share2,
  ShieldCheck,
  CheckCheck,
  RotateCcw,
  ArrowRight,
  UserPlus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { PRESENTER_GUIDE_TIMELINE, PRE_ASSESSMENT_QUESTIONS, POST_ASSESSMENT_QUESTIONS, STAGE_META, STAGE_ORDER } from '../../shared/workshopContent';
import type { WorkshopStage } from '../../shared/types';
import { soundEngine } from '../lib/sound';


export const PresenterDashboard: React.FC = () => {
  const { slug: routeSlug } = useParams();
  const navigate = useNavigate();
  const isUnifiedEntry = !routeSlug;
  const slug = routeSlug || '';
  const posterRef = useRef<HTMLDivElement | null>(null);
  const proofRef = useRef<HTMLDivElement | null>(null);

  const [schoolCodeInput, setSchoolCodeInput] = useState('');
  const [schoolPreview, setSchoolPreview] = useState<{ school_name: string; workshop_title: string; is_demo?: number } | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [pin, setPin] = useState<string>(() => (slug ? readTabSession(`bousla_pin_${slug}`) || '' : ''));
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [overview, setOverview] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);
  const [updatingSession, setUpdatingSession] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [viewCert, setViewCert] = useState('');
  const [csvDelimiter, setCsvDelimiter] = useState<'comma' | 'semicolon'>('comma');
  const [confirmAttendance, setConfirmAttendance] = useState(false);
  const [certificateBusy, setCertificateBusy] = useState(false);
  const location = useLocation();
  const tab = presenterTab(location.state);
  const setTab = (next: TabKey) => {
    if (next === tab) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    navigate({ pathname: location.pathname }, { state: { presenterTab: next } });
  };
  const reviewSession = useRef(false);
  useEffect(() => {
    setConfirmAttendance(false);
    setBulkMsg('');
    setViewCert('');
    if (tab === 'settings' && reviewSession.current) {
      reviewSession.current = false;
      const date = document.getElementById('setting-session_date');
      date?.scrollIntoView({ block: 'center', behavior: 'instant' });
      date?.focus({ preventScroll: true });
    } else window.scrollTo({ top: 0, behavior: 'instant' });
  }, [tab]);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<any>({});
  const settingsBase = useRef<any>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState('');

  // AI Executive Summary
  const [aiSummary, setAiSummary] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [summarySource, setSummarySource] = useState('');
  const reportKey = overview && JSON.stringify([overview.school.school_name, overview.school.presenter_name,
    overview.school.principal_name, overview.impact, overview.satisfaction.count, overview.satisfaction.average]);
  const [summaryKey, setSummaryKey] = useState('');

  // WhatsApp Invite & QR Poster
  const [qrPosterUrl, setQrPosterUrl] = useState('');
  const [proofQrUrl, setProofQrUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [downloadingPoster, setDownloadingPoster] = useState(false);
  const [downloadingProof, setDownloadingProof] = useState(false);
  const [bulkMsg, setBulkMsg] = useState('');
  const [actionError, setActionError] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [issuingProof, setIssuingProof] = useState(false);
  const [proofError, setProofError] = useState('');

  // Trainer Full CRUD state (Add / Edit / Delete participants)
  const [showAddForm, setShowAddForm] = useState(false);
  const [newParticipantName, setNewParticipantName] = useState('');
  const [newParticipantStatus, setNewParticipantStatus] = useState<'confirmed' | 'pending'>('pending');
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editStatus, setEditStatus] = useState<'pending' | 'confirmed' | 'absent'>('confirmed');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadOverview = async (activePin: string, targetSlug = slug, background = false) => {
    if (!targetSlug) return;
    const id = ++requestId.current;
    if (!background) setLoading(true);
    setAuthError('');
    try {
      const data = await api.getPresenterOverview(targetSlug, activePin);
      if (id !== requestId.current) return;
      setOverview(data);
      setActionError(previous => previous === 'تعذّر تحديث البيانات. تعرض اللوحة آخر نسخة تم استلامها.' ? '' : previous);
      if (!background || tab !== 'settings') {
        const old = settingsBase.current;
        setSettingsForm((draft: any) => {
          if (!old || old.id !== data.school.id) return data.school;
          return Object.fromEntries(Object.entries(data.school).map(([field, value]) =>
            [field, draft[field] !== old[field] ? draft[field] : value]));
        });
        settingsBase.current = data.school;
      }
      saveTabSession(`bousla_pin_${data.school.slug}`, activePin);
      setPin(activePin);
      if (isUnifiedEntry) {
        navigate(`/presenter/${data.school.slug}`, { replace: true });
      }
    } catch (e: any) {
      if (id !== requestId.current) return;
      if (overview && ![401, 403, 404].includes(e?.status)) {
        setActionError('تعذّر تحديث البيانات. تعرض اللوحة آخر نسخة تم استلامها.');
      } else {
        if ([401, 403, 404].includes(e?.status)) clearTabSession(`bousla_pin_${targetSlug}`);
        setAuthError(e?.message || 'تعذر فتح لوحة المدرّبة. تحققي من الاتصال ورمز الدخول.');
        setOverview(null);
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    ++requestId.current;
    let active = true;
    setSchoolPreview(null);
    settingsBase.current = null;
    setViewCert('');
    if (!slug) {
      setOverview(null);
      setPin('');
      return () => { active = false; };
    }
    api
      .getSchool(slug)
      .then((res) => {
        if (active && res?.school) {
          setSchoolPreview({
            school_name: res.school.school_name,
            workshop_title: res.school.workshop_title,
            is_demo: res.school.is_demo,
          });
        }
      })
      .catch(() => {});
    const savedPin = readTabSession(`bousla_pin_${slug}`) || '';
    setPin(savedPin);
    setPinInput('');
    setAuthError('');
    setActionError('');
    setBulkMsg('');
    setAiSummary('');
    setOverview(null);
    if (savedPin) {
      void loadOverview(savedPin, slug);
    }
    return () => {
      active = false;
      ++requestId.current;
    };
  }, [slug]);

  const loggedIn = Boolean(overview);
  useEffect(() => {
    if (!slug || !pin || !loggedIn || (tab !== 'live' && tab !== 'certs') ||
        updatingSession || loading || bulkBusy || certificateBusy) return;
    let inFlight = false;
    const refresh = async () => {
      if (document.hidden || inFlight) return;
      inFlight = true;
      try { await loadOverview(pin, slug, true); } finally { inFlight = false; }
    };
    if (tab === 'certs') void refresh();
    const interval = window.setInterval(refresh, 10000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [slug, pin, loggedIn, tab, updatingSession, loading, bulkBusy, certificateBusy]);

  useEffect(() => {
    if (!slug) return;
    const shareUrl = `${window.location.origin}/s/${slug}`;
    let active = true;
    setQrPosterUrl('');
    QRCode.toDataURL(shareUrl, { width: 360, margin: 4, color: { dark: '#0F1D4A', light: '#FFFFFF' } })
      .then((url) => { if (active) setQrPosterUrl(url); })
      .catch(() => {});
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    const code = overview?.executionProof?.verify_code;
    if (!code) {
      setProofQrUrl('');
      return;
    }
    const verifyUrl = `${window.location.origin}/verify/${code}`;
    let active = true;
    setProofQrUrl('');
    QRCode.toDataURL(verifyUrl, { width: 260, margin: 4, color: { dark: '#0F1D4A', light: '#FFFFFF' } })
      .then((url) => { if (active) setProofQrUrl(url); })
      .catch(() => {});
    return () => { active = false; };
  }, [overview?.executionProof?.verify_code]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSlug = isUnifiedEntry ? schoolCodeInput.trim() : slug;
    if (!targetSlug) {
      setAuthError('يرجى إدخال رمز المدرسة أولًا.');
      return;
    }
    await loadOverview(pinInput.trim(), targetSlug);
  };

  const handleQuickUpdate = async (patch: Record<string, unknown>) => {
    setActionError('');
    if (updatingSession) return;
    setUpdatingSession(true);
    try {
      await api.updatePresenterSettings(slug, pin, patch);
      soundEngine.playTick();
      await loadOverview(pin);
    } catch (e: any) {
      setActionError(e?.message || 'تعذر تحديث إعداد الجلسة، يرجى المحاولة مجددًا.');
    } finally {
      setUpdatingSession(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const minutes = parsePositiveMinutes(settingsForm.duration_minutes ?? '');
    setSettingsSavedMsg('');
    if (!minutes) {
      setActionError('أدخلي مدة الورشة كاملة بعدد صحيح من ١ إلى ٢٤٠ دقيقة.');
      return;
    }
    const base = settingsBase.current;
    const dateChanged = base.session_date !== settingsForm.session_date || minutes !== base.duration_minutes;
    const session = settingsForm.session_date || 'دون تاريخ، وسيتوقف إصدار الشهادات الجديدة';
    if (dateChanged && !base.is_demo && !window.confirm(
      `ستُحفظ بيانات الورشة كاملة بتاريخ ${session} ومدة ${durationLabel(minutes)}. لن يتغيّر ما صدر من شهادات. هل تؤكدين الحفظ؟`
    )) return;
    setSavingSettings(true);
    setActionError('');
    try {
      const patch: Record<string, unknown> = {};
      for (const key of ['school_name', 'workshop_title', 'presenter_name', 'presenter_role', 'principal_name', 'session_date']) {
        if (settingsForm[key] !== base[key]) patch[key] = settingsForm[key];
      }
      if (minutes !== base.duration_minutes) patch.duration_minutes = minutes;
      if (!Object.keys(patch).length) {
        setSettingsSavedMsg('لا توجد تغييرات للحفظ.');
        return;
      }
      const saved = await api.updatePresenterSettings(slug, pin, patch);
      setSettingsForm(saved.school);
      settingsBase.current = saved.school;
      await loadOverview(pin);
      setSettingsSavedMsg('تم حفظ هوية المدرسة وإعدادات الورشة بنجاح ✓');
      soundEngine.playSuccess();
    } catch (err: any) {
      setActionError(err?.message || 'تعذر حفظ بيانات الهوية، يرجى التحقق من المدخلات.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopy = (key: string, text: string) => {
    if (!navigator.clipboard) {
      setActionError('النسخ التلقائي غير متاح في هذا المتصفح. افتحي الصفحة عبر اتصال آمن.');
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        setTimeout(() => setCopiedKey(''), 2200);
      })
      .catch(() => {
        setActionError('تعذر النسخ التلقائي — يرجى النسخ يدويًا.');
      });
  };

  const handleDownloadPoster = async () => {
    if (!posterRef.current) return;
    setDownloadingPoster(true);
    setActionError('');
    try {
      const dataUrl = await toPng(posterRef.current, { pixelRatio: 2.5, backgroundColor: '#ffffff' });
      const a = document.createElement('a');
      a.download = `بوستر-دعوة-${slug}.png`;
      a.href = dataUrl;
      a.click();
      soundEngine.playSuccess();
    } catch {
      setActionError('تعذر تصدير البوستر كصورة PNG — يمكنك استخدام زر «حفظ / طباعة PDF».');
    } finally {
      setDownloadingPoster(false);
    }
  };

  const handleGenerateExecutiveSummary = async () => {
    if (!overview) return;
    setAiLoading(true);
    setActionError('');
    try {
      const res = await api.aiImpactSummary({
        schoolName: overview.school.school_name,
        presenterName: overview.school.presenter_name,
        principalName: overview.school.principal_name,
        totalParticipants: overview.impact.totalParticipants,
        matchedPairsCount: overview.impact.matchedPairsCount,
        preAvgPercent: overview.impact.preAvgPercent,
        postAvgPercent: overview.impact.postAvgPercent,
        percentagePointDiff: overview.impact.percentagePointDiff,
        satisfactionAvg: overview.satisfaction.average,
      });
      setAiSummary(res.summary);
      setSummaryKey(reportKey);
      setSummarySource(res.source === 'workers-ai' ? 'مسودة مولّدة بالذكاء الاصطناعي' : 'ملخص محسوب من سجل الجلسة');
      soundEngine.playSuccess();
    } catch (err: any) {
      setActionError(err?.message || 'تعذر توليد الملخص التنفيذي حاليًا، يرجى المحاولة لاحقًا.');
    } finally {
      setAiLoading(false);
    }
  };

  // ==================== PIN LOGIN GATE ====================
  if (!overview) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4 py-6">
        <form onSubmit={handlePinSubmit} aria-labelledby="presenter-login-title" className="studio-card relative w-full max-w-md rounded-3xl p-5 sm:p-8 space-y-4 text-center">
          <HomeLink school={slug} className="mx-auto flex w-fit min-h-11 items-center gap-2 rounded-2xl bg-[#EBF3FF] px-4 py-2 text-sm font-bold text-[#214FBD]">
            <ArrowRight aria-hidden="true" className="h-4 w-4"/>
            <span>{slug ? 'افتتاحية المدرسة' : 'الصفحة الرئيسية'}</span>
            <Lock aria-hidden="true" className="h-5 w-5"/>
          </HomeLink>
          <div>
            <h1 id="presenter-login-title" className="text-2xl font-bold text-[#0F1D4A]">لوحة المدرّبة</h1>
            {!isUnifiedEntry && schoolPreview && (
              <div className="mt-2 rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] px-3.5 py-2.5">
                <p className="text-sm font-extrabold text-[#0F1D4A]">{schoolPreview.school_name}</p>
                <p className="mt-0.5 text-sm font-semibold text-[#08746C]">{schoolPreview.workshop_title}</p>
              </div>
            )}
            <p className="mt-2 text-sm text-[#526591] leading-relaxed">
              {isUnifiedEntry
                ? 'أدخلي رمز المدرسة الموجود في دعوة المعلمات، ثم رمزك الخاص بالمدرّبة.'
                : 'لإدارة جلسة المدرسة، استخدمي الرمز السري المخصّص لكِ كمدرّبة.'}
            </p>
          </div>
          {!isUnifiedEntry && (slug === 'demo' || Number(schoolPreview?.is_demo) === 1) && (
            <button
              type="button"
              disabled={demoLoading || loading}
              onClick={async () => {
                setDemoLoading(true);
                setAuthError('');
                try {
                  const res = await api.presenterDemoLogin(slug);
                  await loadOverview(res.sessionToken, slug);
                  soundEngine.playSuccess();
                } catch (err: any) {
                  setAuthError(err?.message || 'تعذر فتح المعاينة الفورية للوحة المدرّبة.');
                } finally {
                  setDemoLoading(false);
                }
              }}
              className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#0D9488] via-[#2553EB] to-[#0B1636] px-4 py-3 text-sm font-extrabold text-white shadow-xl shadow-[#2553EB]/25 transition hover:scale-[1.01] disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
              <span>
                {demoLoading
                  ? 'جارٍ فتح المعاينة الفورية...'
                  : 'معاينة لوحة المدرّبة التجريبية'}
              </span>
            </button>
          )}
          {!isUnifiedEntry && (
            <GoogleSignInButton
              label="أو استخدمي رمز المدرّبة"
              onCredential={async (credential) => {
                const res = await api.presenterGoogleLogin(slug, credential);
                await loadOverview(res.pin, slug);
              }}
            />
          )}
          {isUnifiedEntry && (
            <label className="block space-y-1.5 text-start text-sm font-bold text-[#253B68]">
              <span>رمز المدرسة</span>
              <input
                type="text"
                autoCapitalize="characters"
                autoComplete="off"
                dir="auto"
                required
                value={schoolCodeInput}
                onChange={(e) => {
                  setSchoolCodeInput(e.target.value);
                  setAuthError('');
                }}
                placeholder="مثال: DEMO26"
                className="min-h-[48px] w-full rounded-xl border border-[#A8B8D4] bg-[#F8FBFF] px-4 text-center text-base font-bold text-[#0F1D4A] placeholder:font-normal placeholder:text-[#5D6F90] focus-visible:outline-2 focus-visible:outline-[#2553EB]"
              />
            </label>
          )}
          <label className="block space-y-1.5 text-start text-sm font-bold text-[#253B68]">
            <span>الرمز السري للمدرّبة</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-[#A8B8D4] bg-[#F8FBFF] px-4 text-center text-lg font-bold tracking-widest text-[#0F1D4A] focus-visible:outline-2 focus-visible:outline-[#2553EB]"
            />
          </label>
          {authError && <p role="alert" className="text-xs font-bold text-rose-600">{authError}</p>}
          <button
            type="submit"
            disabled={loading || !pinInput.trim() || (isUnifiedEntry && !schoolCodeInput.trim())}
            className="min-h-[48px] w-full rounded-2xl bg-[#2553EB] text-base font-bold text-white shadow-lg shadow-[#2553EB]/25 hover:bg-[#1D44C8] disabled:opacity-60"
          >
            {loading ? 'جارٍ التحقق...' : 'دخول إلى لوحة المدرّبة'}
          </button>
          {slug && (
            <HomeLink className="inline-flex min-h-11 items-center px-3 text-sm font-bold text-[#4B5D8A] underline underline-offset-4 hover:text-[#2553EB]">
              الصفحة الرئيسية
            </HomeLink>
          )}
        </form>
      </main>
    );
  }

  const { school, impact, satisfaction, roster, executionProof, lastUpdatedAt } = overview;
  const shareUrl = `${window.location.origin}/s/${school.slug}`;
  const projectorUrl = `${window.location.origin}/projector/${school.slug}`;
  const pendingAttendanceCount = roster.filter((p: any) => p.attendance_status === 'pending').length;
  const confirmedWithoutCertCount = roster.filter(
    (p: any) => p.attendance_status === 'confirmed' && p.workshop_complete && !p.has_certificate_history
  ).length;
  const confirmedCount = roster.filter((p: any) => p.attendance_status === 'confirmed').length;

  const isDemo = Boolean(school.is_demo);
  const serverTime = Date.parse(lastUpdatedAt) || Date.now();
  const dateBlocked = Boolean(certificateDateError(school, serverTime));
  const needsDate = !isDemo && !validDate(school.session_date);
  const futureDate = dateBlocked && !needsDate;
  const closingLocked = school.mode === 'live' && school.active_stage !== 'certificate';
  const proofAllowed = !dateBlocked && confirmedCount > 0;

  const downloadReport = async () => {
    setExporting(true);
    setActionError('');
    try {
      const blob = await api.exportPresenterCsv(slug, pin, csvDelimiter);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `تقرير-البوصلة-${school.slug}${csvDelimiter === 'semicolon' ? '-إقليمي' : ''}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'تعذر تنزيل سجل الجلسة.');
    } finally {
      setExporting(false);
    }
  };

  const handleBulkConfirmAttendance = async () => {
    setConfirmAttendance(false);
    setBulkBusy(true);
    setBulkMsg('');
    setActionError('');
    try {
      const res = await api.bulkConfirmAttendance(slug, pin);
      await loadOverview(pin);
      setBulkMsg(`تم اعتماد حضور ${res.updatedCount} مشاركة دفعة واحدة ✓`);
      soundEngine.playSuccess();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر اعتماد حضور المشاركات.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkIssueCerts = async () => {
    setBulkBusy(true);
    setBulkMsg('');
    setActionError('');
    try {
      const res = await api.bulkIssueCertificates(slug, pin);
      await loadOverview(pin);
      setBulkMsg(`تم إصدار ${res.issuedCount} شهادة حضور للمعتمدات دفعة واحدة ✓`);
      soundEngine.playSuccess();
    } catch (e: any) {
      setActionError(e?.message || 'تعذر إصدار الشهادات دفعة واحدة.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleIssueExecutionProof = async () => {
    setIssuingProof(true);
    setProofError('');
    try {
      await api.issueExecutionProof(slug, pin);
      await loadOverview(pin);
      soundEngine.playSuccess();
    } catch (e: any) {
      setProofError(e?.message || 'تعذر إصدار إثبات التنفيذ؛ يرجى المحاولة مجددًا.');
    } finally {
      setIssuingProof(false);
    }
  };

  const handleDownloadProof = async () => {
    if (!proofRef.current) return;
    setDownloadingProof(true);
    setActionError('');
    try {
      const dataUrl = await toPng(proofRef.current, {
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
        filter: node => !node.classList?.contains('no-print'),
      });
      const a = document.createElement('a');
      a.download = `إثبات-تنفيذ-${slug}.png`;
      a.href = dataUrl;
      a.click();
      soundEngine.playSuccess();
    } catch {
      setActionError('تعذر حفظ إثبات التنفيذ كصورة PNG — يمكنك استخدام زر «طباعة PDF».');
    } finally {
      setDownloadingProof(false);
    }
  };

  const whatsappInviteText = `✨ دعوة لحضور ورشة تفاعلية قصيرة ✨
📌 *${school.workshop_title}*
🏫 ${school.school_name}
👩‍🏫 ${school.presenter_role}: أ. ${school.presenter_name}
${school.session_date ? `📅 التاريخ: ${school.session_date}\n` : ''}⏱ المدة: ${durationLabel(school.duration_minutes)}
🔑 رمز الجلسة: *${school.join_code}*

🔗 رابط الدخول المباشر من الجوال:
${shareUrl}

(تتضمن الورشة قياس أثر قبلي وبعدي، مخرج «بوصلة حصتي» PDF، وشهادة حضور وفق اعتماد المدرّبة، مع رمز للتحقق)`;

  const tabs: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { key: 'live', label: 'التحكم المباشر', icon: Radio },
    { key: 'roster', label: `المشاركات (${roster.length})`, icon: Users },
    { key: 'impact', label: 'قياس الأثر والتقارير', icon: BarChart3 },
    { key: 'certs', label: 'الشهادات', icon: Award },
    { key: 'proof', label: 'إثبات التنفيذ', icon: ShieldCheck },
    { key: 'settings', label: 'الهوية والدعوة والدليل', icon: Settings },
  ];

  return (
    <div className="min-h-screen pb-16 print:min-h-0 print:pb-0">
      {/* Top Bar */}
      <header className="no-print sm:sticky sm:top-0 z-40 border-b border-[#DCE5F2] bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <HomeLink school={school.slug}
              className="inline-flex h-11 min-w-11 shrink-0 justify-center items-center gap-1 rounded-xl border border-[#DCE5F2] bg-white px-3 text-xs font-bold text-[#4B5D8A] transition hover:border-[#2553EB] hover:text-[#2553EB]"
            >
              <ArrowRight className="h-4 w-4" />
              <span className="hidden sm:inline">افتتاحية المدرسة</span>
            </HomeLink>
            <div className="min-w-0 break-words">
              <p className="text-xs font-bold text-[#0D9488]">{school.school_name}{isDemo && ' • جلسة تجريبية'}</p>
              <h1 className="text-lg font-bold text-[#0F1D4A]">
                لوحة المدرّبة — أ. {school.presenter_name}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('link', shareUrl)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2 text-xs font-bold text-[#0F1D4A] hover:border-[#2553EB]"
            >
              {copiedKey === 'link' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'link' ? 'تم النسخ ✓' : 'نسخ رابط المعلمات'}</span>
            </button>
            <a
              href={projectorUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1D4A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1E293B]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>شاشة العرض الجماعي</span>
            </a>
            <button
              type="button"
              disabled={loading || updatingSession}
              onClick={() => loadOverview(pin, slug, tab === 'settings')}
              title="تحديث البيانات"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCE5F2] bg-white text-[#4B5D8A] hover:text-[#2553EB]"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" className="rounded-xl border border-[#DCE5F2] px-3 py-2 text-xs font-bold"
              onClick={() => {
                clearTabSession(`bousla_pin_${school.slug}`);
                window.location.replace('/presenter');
              }}>
              تسجيل الخروج
            </button>
          </div>
        </div>

        {/* 5 Isolated Portal Tabs */}
        <nav aria-label="أقسام لوحة المدرّبة" className="mx-auto grid max-w-6xl grid-cols-3 gap-1 px-2 pb-2 sm:flex sm:flex-wrap sm:px-4">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setTab(t.key)}
                className={`inline-flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-xl px-1.5 py-2 text-[11px] sm:gap-1.5 sm:px-4 sm:text-sm font-bold transition ${
                  active ? 'bg-[#2553EB] text-white shadow-sm' : 'text-[#526591] hover:bg-[#EDF4FF]'
                }`}
              >
                <Icon className="hidden h-4 w-4 shrink-0 sm:block" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 space-y-6">
        {actionError && (
          <div role="alert" className="no-print flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError('')}
              aria-label="إغلاق رسالة الخطأ"
              className="text-rose-600 hover:text-rose-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {/* ==================== TAB 1: LIVE CONTROL ==================== */}
        {tab === 'live' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#526591]">
              <span>مؤشرات الجلسة المباشرة (انقري على أي بطاقة للانتقال لتفاصيلها)</span>
              {lastUpdatedAt && (
                <span>
                  آخر تحديث:{' '}
                  {new Date(lastUpdatedAt).toLocaleTimeString('ar-SA', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              )}
            </div>
            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-5">
              <button
                type="button"
                onClick={() => setTab('roster')}
                className="studio-card rounded-2xl p-4 sm:p-5 text-right transition hover:border-[#2553EB] hover:shadow-md"
              >
                <span className="text-xs font-bold text-[#526591]">المسجلات</span>
                <p className="mt-1 text-3xl font-bold text-[#0F1D4A]">{roster.length}</p>
                <span className="mt-1 block text-[11px] font-semibold text-[#526591]">عرض السجل ←</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('roster')}
                className="studio-card rounded-2xl p-4 sm:p-5 text-right transition hover:border-[#0D9488] hover:shadow-md"
              >
                <span className="text-xs font-bold text-[#526591]">الحاضرات المؤكدات</span>
                <p className="mt-1 text-3xl font-bold text-emerald-600">{confirmedCount}</p>
                <span className="mt-1 block text-[11px] font-semibold text-[#0D9488]">
                  قيد المراجعة: {pendingAttendanceCount} ←
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTab('roster')}
                className="studio-card rounded-2xl p-4 sm:p-5 text-right transition hover:border-[#2553EB] hover:shadow-md"
              >
                <span className="text-xs font-bold text-[#526591]">المكملات</span>
                <p className="mt-1 text-3xl font-bold text-indigo-600">
                  {overview.completedAllCount ?? roster.filter((r: any) => r.workshop_complete).length}
                </p>
                <span className="mt-1 block text-[11px] font-semibold text-[#526591]">أتممن الخطوات الثماني ←</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('impact')}
                className="studio-card rounded-2xl p-4 sm:p-5 text-right transition hover:border-[#2553EB] hover:shadow-md"
              >
                <span className="text-xs font-bold text-[#526591]">قياسات صالحة للمقارنة</span>
                <p className="mt-1 text-3xl font-bold text-[#2553EB]">{impact.matchedPairsCount}</p>
                <span className="mt-1 block text-[11px] font-semibold text-[#526591]">
                  قبلي: {impact.preCount} • بعدي: {impact.postCount} ←
                </span>
              </button>
              <button
                type="button"
                onClick={() => setTab('certs')}
                className="studio-card col-span-2 lg:col-span-1 rounded-2xl p-4 sm:p-5 text-right transition hover:border-[#0D9488] hover:shadow-md"
              >
                <span className="text-xs font-bold text-[#526591]">الشهادات الصادرة</span>
                <p className="mt-1 text-3xl font-bold text-[#0D9488]">
                  {roster.filter((r: any) => Boolean(r.certificate)).length}
                </p>
                <span className="mt-1 block text-[11px] font-semibold text-[#526591]">إدارة الشهادات ←</span>
              </button>
            </div>

            {/* Chart 3: Station & Assessment Completion Funnel */}
            {(() => {
              const totalBase = Math.max(roster.length, 1);
              const sc = overview.stationCounts || {
                goal: roster.filter((r: any) => r.savedStations?.includes('goal')).length,
                priority: roster.filter((r: any) => r.savedStations?.includes('priority')).length,
                time: roster.filter((r: any) => r.savedStations?.includes('time')).length,
                classroom: roster.filter((r: any) => r.savedStations?.includes('classroom')).length,
                week_plan: roster.filter((r: any) => r.savedStations?.includes('week_plan')).length,
              };
              const funnelSteps = [
                { key: 'warmup', label: 'التهيئة', count: roster.filter((p: any) => p.warmup_challenge?.trim()).length, color: '#0D9488' },
                { key: 'pre', label: 'القياس القبلي', count: impact.preCount || 0, color: '#2553EB' },
                { key: 'goal', label: '١. حددي الوجهة', count: sc.goal || 0, color: '#1D4ED8' },
                { key: 'priority', label: '٢. الأولويات', count: sc.priority || 0, color: '#0284C7' },
                { key: 'time', label: '٣. زمن الحصة', count: sc.time || 0, color: '#0D9488' },
                { key: 'classroom', label: '٤. إدارة الصف', count: sc.classroom || 0, color: '#059669' },
                { key: 'post', label: 'القياس البعدي', count: impact.postCount || 0, color: '#D97706' },
                { key: 'week_plan', label: 'خطة الأسبوع', count: sc.week_plan || 0, color: '#7C3AED' },
              ];
              return (
                <div className="studio-card rounded-3xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base sm:text-lg font-bold text-[#0F1D4A]">
                        قمع إكمال المحطات الأربع والقياسات
                      </h2>
                      <p className="text-xs text-[#526591]">
                        متابعة حيّة لنسبة إنجاز المعلمات عبر مسار الورشة (من إجمالي {roster.length} مسجلة)
                      </p>
                    </div>
                    <span className="rounded-full bg-[#EBF3FF] px-3 py-1 text-xs font-bold text-[#2553EB]">
                      متوسط الرضا: {satisfaction.average ? `${satisfaction.average} / 5` : '—'}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {funnelSteps.map((step) => {
                      const pct = roster.length > 0 ? Math.min(100, Math.round((step.count / totalBase) * 100)) : 0;
                      return (
                        <div key={step.key} className="grid grid-cols-12 items-center gap-2 text-xs">
                          <span className="col-span-4 sm:col-span-3 truncate font-bold text-[#0F1D4A]">
                            {step.label}
                          </span>
                          <div className="col-span-6 sm:col-span-7 h-3 overflow-hidden rounded-full bg-[#EBF3FF]">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${pct}%`, backgroundColor: step.color }}
                            />
                          </div>
                          <span className="col-span-2 text-left font-mono font-bold text-[#4B5D8A]">
                            {step.count} ({pct}٪)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Mode Switcher */}
            <div className="studio-card rounded-3xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#0F1D4A]">نمط تشغيل الورشة</h2>
                  <p className="text-xs text-[#526591]">
                    في «التفاعل المفتوح» تنتقل المعلمة بحرية؛ وفي «الجلسة الحية» تتحكمين أنتِ بفتح كل محطة.
                  </p>
                </div>
                <div className="flex rounded-2xl bg-[#EEF4FF] p-1">
                  <button
                    type="button"
                    disabled={updatingSession || school.mode === 'open'}
                    aria-pressed={school.mode === 'open'}
                    onClick={() => handleQuickUpdate({ mode: 'open' })}
                    className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                      school.mode === 'open' ? 'bg-[#2553EB] text-white shadow-xs' : 'text-[#4B5D8A]'
                    }`}
                  >
                    تفاعل مفتوح متسلسل
                  </button>
                  <button
                    type="button"
                    disabled={updatingSession || school.mode === 'live'}
                    aria-pressed={school.mode === 'live'}
                    onClick={() => handleQuickUpdate({ mode: 'live' })}
                    className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                      school.mode === 'live' ? 'bg-[#0D9488] text-white shadow-xs' : 'text-[#4B5D8A]'
                    }`}
                  >
                    جلسة حية موجهة
                  </button>
                </div>
              </div>

              <p className="text-sm font-semibold text-[#4B5D8A]">
                {school.mode === 'live' ? 'اختاري المرحلة لفتحها للمشاركات وتحديث شاشة القاعة.' : 'اختاري ما يظهر على شاشة القاعة. تتقدم كل مشاركة في رحلتها بالترتيب.'}
              </p>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {STAGE_ORDER.map((st: WorkshopStage, i) => {
                  const isCurrent = school.active_stage === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={updatingSession || isCurrent}
                    aria-pressed={isCurrent}
                    onClick={() => handleQuickUpdate({ active_stage: st })}
                      className={`flex items-center justify-between rounded-2xl border p-3.5 text-right transition ${
                        isCurrent
                          ? 'border-[#2553EB] bg-[#EBF3FF] ring-2 ring-[#2553EB]/20'
                          : 'border-[#DCE5F2] bg-white hover:border-[#2553EB]/40'
                      }`}
                    >
                      <div>
                        <span className="text-[11px] font-bold text-[#0D9488]">
                          {st === 'certificate' ? 'الختام' : `الخطوة ${i + 1}`} • {durationLabel(STAGE_META[st].minutes)}
                        </span>
                        <p className="text-sm font-bold text-[#0F1D4A]">{STAGE_META[st].title}</p>
                      </div>
                      {isCurrent && (
                        <span className="rounded-full bg-[#2553EB] px-2.5 py-0.5 text-[10px] font-bold text-white">
                          نشطة
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: ROSTER & ATTENDANCE (FULL CRUD) ==================== */}
        {tab === 'roster' && (
          <div className="studio-card rounded-3xl p-6 overflow-x-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#0F1D4A]">سجل المشاركات والحضور</h2>
                <p className="text-xs text-[#526591]">
                  إجمالي المنضمات: {roster.length} • حضور مؤكد: {confirmedCount} • قيد المراجعة: {pendingAttendanceCount}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2553EB] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1D44C8]"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>{showAddForm ? 'إغلاق الإضافة' : 'إضافة مشاركة'}</span>
                </button>
                {pendingAttendanceCount > 0 && (
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => setConfirmAttendance(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CheckCheck className="h-4 w-4" />
                    <span>اعتماد حضور الجميع دفعة واحدة ({pendingAttendanceCount})</span>
                  </button>
                )}
              </div>
            </div>

            {confirmAttendance && (
              <div role="group" aria-label="تأكيد اعتماد الحضور" className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
                <span>هل تحققتِ من حضور جميع المشاركات قيد المراجعة؟ سيُعتمد حضورهن دفعة واحدة.</span>
                <button type="button" onClick={handleBulkConfirmAttendance} className="rounded-xl bg-[#0F1D4A] px-4 py-2 font-bold text-white">نعم، اعتماد الحضور</button>
                <button type="button" onClick={() => setConfirmAttendance(false)} className="px-3 py-2 font-bold">إلغاء</button>
              </div>
            )}
            {showAddForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (newParticipantName.trim().length < 2) return;
                  setAddingParticipant(true);
                  setActionError('');
                  try {
                    await api.addPresenterParticipant(slug, pin, {
                      displayName: newParticipantName.trim(),
                      attendanceStatus: newParticipantStatus,
                    });
                    setNewParticipantName('');
                    setShowAddForm(false);
                    await loadOverview(pin);
                    setBulkMsg('تمت إضافة المشاركة بنجاح ✓');
                    soundEngine.playSuccess();
                  } catch (err: any) {
                    setActionError(err?.message || 'تعذر إضافة المشاركة.');
                  } finally {
                    setAddingParticipant(false);
                  }
                }}
                className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#2553EB]/25 bg-[#F4F8FF] p-4"
              >
                <input
                  type="text"
                  required
                  aria-label="اسم المشاركة"
                  maxLength={120}
                  value={newParticipantName}
                  onChange={(e) => setNewParticipantName(e.target.value)}
                  placeholder="اسم المشاركة الكامل (مثال: أ. نورة العتيبي)"
                  className="min-h-[42px] flex-1 min-w-[200px] rounded-xl border border-[#DCE5F2] bg-white px-3.5 text-sm font-semibold focus:border-[#2553EB] focus:outline-none"
                />
                <select
                  aria-label="حالة حضور المشاركة الجديدة"
                  value={newParticipantStatus}
                  onChange={(e) => setNewParticipantStatus(e.target.value as 'confirmed' | 'pending')}
                  className="min-h-[42px] rounded-xl border border-[#DCE5F2] bg-white px-3 text-xs font-bold text-[#0F1D4A]"
                >
                  <option value="confirmed">حضور مؤكد</option>
                  <option value="pending">قيد المراجعة</option>
                </select>
                <button
                  type="submit"
                  disabled={addingParticipant || newParticipantName.trim().length < 2}
                  className="min-h-[42px] rounded-xl bg-[#0D9488] px-5 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
                >
                  {addingParticipant ? 'جارٍ الحفظ...' : 'حفظ المشاركة'}
                </button>
              </form>
            )}

            {bulkMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
                {bulkMsg}
              </div>
            )}
            {roster.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#526591]">لم تنضم أي معلمة بعد. شاركي الرابط أو أضيفي مشاركة يدويًا!</p>
            ) : (
              <table className="block w-full text-right text-sm md:table">
                <thead className="sr-only md:not-sr-only md:table-header-group border-b border-[#DCE5F2] text-xs font-bold text-[#526591]">
                  <tr>
                    <th className="py-3 px-2">الاسم</th>
                    <th className="py-3 px-2">الحضور</th>
                    <th className="py-3 px-2">القبلي</th>
                    <th className="py-3 px-2">البعدي</th>
                    <th className="py-3 px-2">المحطات المنجزة</th>
                    <th className="py-3 px-2">إجراءات (تعديل / حذف / استكمال)</th>
                  </tr>
                </thead>
                <tbody className="grid gap-3 md:table-row-group md:divide-y md:divide-[#EEF4FF]">
                  {roster.map((p: any) => {
                    const isEditing = editingId === p.id;
                    const isConfirmingDelete = confirmDeleteId === p.id;
                    return (
                      <tr key={p.id} className="grid grid-cols-2 items-start gap-x-2 rounded-xl border border-[#DCE5F2] p-3 hover:bg-[#F8FBFF] md:table-row md:border-0 md:p-0">
                        <td className="col-span-2 break-words px-2 py-2 font-bold text-[#0F1D4A] md:py-3"><span className="sr-only">اسم المشاركة </span>
                          {isEditing ? (
                            <input
                              type="text"
                              aria-label="تعديل اسم المشاركة"
                              maxLength={120}
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full min-w-[160px] rounded-lg border border-[#2553EB] bg-white px-2.5 py-1 text-xs font-bold"
                            />
                          ) : (
                            p.display_name
                          )}
                        </td>
                        <td className="px-2 py-2 md:py-3"><span className="mb-1 block text-[11px] text-[#526591] md:hidden">الحضور</span>
                          {isEditing ? (
                            <select
                              aria-label="تعديل حالة الحضور"
                              value={editStatus}
                              onChange={(e) => setEditStatus(e.target.value as 'pending' | 'confirmed' | 'absent')}
                              className="rounded-lg border border-[#2553EB] bg-white px-2 py-1 text-xs font-bold"
                            >
                              <option value="confirmed">مؤكد</option>
                              <option value="pending">قيد المراجعة</option>
                              <option value="absent">لم يثبت</option>
                            </select>
                          ) : (
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                                p.attendance_status === 'confirmed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : p.attendance_status === 'absent'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {p.attendance_status === 'confirmed'
                                ? 'مؤكد'
                                : p.attendance_status === 'absent'
                                ? 'لم يثبت'
                                : 'قيد المراجعة'}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 md:py-3"><span className="mb-1 block text-[11px] text-[#526591] md:hidden">القياس القبلي</span>
                          {p.pre ? `${p.pre.score}/${p.pre.max_score}${p.pre.is_late ? ' (متأخر)' : ''}` : '—'}
                        </td>
                        <td className="px-2 py-2 md:py-3"><span className="mb-1 block text-[11px] text-[#526591] md:hidden">القياس البعدي</span>{p.post ? `${p.post.score}/${p.post.max_score}` : '—'}</td>
                        <td className="px-2 py-2 md:py-3"><span className="mb-1 block text-[11px] text-[#526591] md:hidden">مخرجات المحطات</span>
                          {p.savedStations.filter((key: string) => key !== 'week_plan').length} من 4
                          {p.savedStations.includes('week_plan') && <span className="block text-xs text-[#08746C]">خطة الأسبوع محفوظة</span>}
                        </td>
                        <td className="col-span-2 py-3 px-2">
                          <div className="flex flex-wrap items-center gap-1.5 [&>button]:min-h-9">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={savingEdit || editName.trim().length < 2}
                                  onClick={async () => {
                                    if (p.certificate && editStatus !== 'confirmed' &&
                                      !window.confirm('تغيير حالة الحضور يلغي الشهادة السارية. هل تريدين المتابعة؟')) return;
                                    if (p.certificate && editStatus === 'confirmed' && editName.trim() !== p.display_name &&
                                      !window.confirm('تصحيح الاسم يلغي رقم الشهادة السابق ويصدر رقمًا جديدًا. هل تريدين المتابعة؟')) return;
                                    setSavingEdit(true);
                                    setActionError('');
                                    try {
                                      await api.updatePresenterParticipant(slug, pin, p.id, {
                                        displayName: editName.trim(),
                                        attendanceStatus: editStatus,
                                      });
                                      setEditingId(null);
                                      await loadOverview(pin);
                                      setBulkMsg('تم تحديث بيانات المشاركة بنجاح ✓');
                                      soundEngine.playSuccess();
                                    } catch (err: any) {
                                      setActionError(err?.message || 'تعذر تحديث بيانات المشاركة.');
                                    } finally {
                                      setSavingEdit(false);
                                    }
                                  }}
                                  className="rounded-lg bg-[#2553EB] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#1D44C8]"
                                >
                                  حفظ
                                </button>
                                <button
                                  type="button"
                                  aria-label="إلغاء تعديل المشاركة"
                                  onClick={() => setEditingId(null)}
                                  className="inline-flex items-center rounded-lg border border-[#DCE5F2] bg-white px-2 py-1 text-xs font-bold text-[#526591]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : isConfirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  disabled={deletingId === p.id}
                                  onClick={async () => {
                                    setDeletingId(p.id);
                                    setActionError('');
                                    try {
                                      await api.deletePresenterParticipant(slug, pin, p.id);
                                      setConfirmDeleteId(null);
                                      await loadOverview(pin);
                                      setBulkMsg(`تم حذف سجل ${p.display_name} بنجاح ✓`);
                                      soundEngine.playTick();
                                    } catch (err: any) {
                                      setActionError(err?.message || 'تعذر حذف سجل المشاركة.');
                                    } finally {
                                      setDeletingId(null);
                                    }
                                  }}
                                  className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-700"
                                >
                                  {p.certificate ? 'تأكيد حذف المشاركة وشهادتها' : 'تأكيد الحذف'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-[#DCE5F2] bg-white px-2.5 py-1 text-xs font-bold text-[#526591]"
                                >
                                  إلغاء
                                </button>
                              </>
                            ) : (
                              <>
                                {p.attendance_status !== 'confirmed' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setActionError('');
                                      try {
                                        await api.updatePresenterParticipant(slug, pin, p.id, { attendanceStatus: 'confirmed' });
                                        await loadOverview(pin);
                                      } catch (err: any) {
                                        setActionError(err?.message || 'تعذر تأكيد الحضور.');
                                      }
                                    }}
                                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                                  >
                                    تأكيد
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(p.id);
                                    setEditName(p.display_name);
                                    setEditStatus(p.attendance_status);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5F2] bg-white px-2.5 py-1 text-xs font-bold text-[#2553EB] hover:border-[#2553EB]"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>تعديل</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteId(p.id);
                                    setEditingId(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>حذف</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopy(
                                      `rec-${p.id}`,
                                      `${window.location.origin}/s/${school.slug}#resume=${encodeURIComponent(p.recovery_token)}`
                                    )
                                  }
                                  className="rounded-lg border border-[#DCE5F2] bg-white px-2.5 py-1 text-xs font-bold text-[#4B5D8A] hover:border-[#2553EB]"
                                >
                                  {copiedKey === `rec-${p.id}` ? 'نُسخ ✓' : 'استكمال'}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ==================== TAB 3: IMPACT & REPORTS ==================== */}
        {tab === 'impact' && (
          <div className="space-y-6">
            <div className="no-print flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-[#0F1D4A]">تقرير قياس الأثر المزدوج (قبلي / بعدي)</h2>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4B5D8A]">
                  فاصل الأعمدة
                  <select value={csvDelimiter} onChange={e => setCsvDelimiter(e.target.value === 'semicolon' ? 'semicolon' : 'comma')}
                    className="min-h-11 rounded-xl border border-[#DCE5F2] bg-white px-2 py-2 text-[#0F1D4A]">
                    <option value="comma">فاصلة (قياسي)</option>
                    <option value="semicolon">فاصلة منقوطة (Excel الإقليمي)</option>
                  </select>
                </label>
                <button
                  type="button" disabled={exporting} onClick={downloadReport}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E]"
                >
                  <Download className="h-4 w-4" />
                  <span>{exporting ? 'جارٍ تنزيل السجل…' : 'تصدير سجل المشاركات (CSV)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#2553EB] bg-white px-4 py-2 text-xs font-bold text-[#2553EB] hover:bg-[#2553EB] hover:text-white"
                >
                  <Printer className="h-4 w-4" />
                  <span>طباعة تقرير الأثر PDF</span>
                </button>
              </div>
            </div>

            <div className="print-sheet studio-card rounded-3xl p-6 sm:p-8 space-y-6 bg-white">
              <div className="border-b border-[#DCE5F2] pb-4">
                <p className="text-xs font-bold text-[#0D9488]">{school.school_name}</p>
                <h3 className="text-2xl font-bold text-[#0F1D4A]">تقرير قياس الأثر — {school.workshop_title}</h3>
                {isDemo && <p className="mt-2 text-sm font-bold text-amber-800">تقرير تجريبي للتدريب</p>}
                <p className="mt-2 text-sm text-[#526591]">{school.session_date || 'تاريخ الانعقاد غير مسجل'} • {durationLabel(school.duration_minutes)} • المنضمات {roster.length} • الحاضرات المعتمدات {confirmedCount}</p>
                <p className="mt-1 text-xs text-[#526591]">
                  {school.presenter_role}: أ. {school.presenter_name}{school.principal_name && ` • مديرة المدرسة: أ. ${school.principal_name}`}
                </p>
              </div>

              {!impact.hasSufficientData ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">
                  لا توجد بيانات كافية للمقارنة المزدوجة بعد (عدد الأزواج المكتملة: 0). تُحسب المقارنة فقط لمن أتممن
                  القياس القبلي الصالح والقياس البعدي معًا دون تحويل القيم المفقودة إلى صفر.
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-5 text-center">
                    <span className="text-xs font-bold text-[#526591]">متوسط القبلي (من ٤)</span>
                    <p className="mt-1 text-3xl font-bold text-[#2553EB]">{impact.preAvgScore}</p>
                    <span className="text-xs font-semibold text-[#526591]">{impact.preAvgPercent}٪</span>
                  </div>
                  <div className="rounded-2xl border border-[#0D9488]/30 bg-[#F0FDFA] p-5 text-center">
                    <span className="text-xs font-bold text-[#526591]">متوسط البعدي (من ٤)</span>
                    <p className="mt-1 text-3xl font-bold text-[#0D9488]">{impact.postAvgScore}</p>
                    <span className="text-xs font-semibold text-[#526591]">{impact.postAvgPercent}٪</span>
                  </div>
                  <div className="rounded-2xl border border-[#DCE5F2] bg-white p-5 text-center">
                    <span className="text-xs font-bold text-[#526591]">الفارق بالنقاط المئوية</span>
                    <p className="mt-1 text-3xl font-bold text-[#0F1D4A]">
                      <bdi dir="ltr">{impact.percentagePointDiff > 0 ? `+${impact.percentagePointDiff}` : impact.percentagePointDiff}</bdi>
                    </p>
                    <span className="text-xs font-semibold text-[#526591]">
                      الأزواج المكتملة: {impact.matchedPairsCount}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-4 text-sm font-semibold text-[#43577E]">
                <div className="rounded-xl bg-[#F8FBFF] p-3">قبلي فقط (ناقص): {impact.preOnlyCount}</div>
                <div className="rounded-xl bg-[#F8FBFF] p-3">بعدي فقط (ناقص): {impact.postOnlyCount}</div>
                <div className="rounded-xl bg-[#F8FBFF] p-3">قبلي متأخر (مستبعد): {impact.latePreExcludedCount}</div>
                <div className="rounded-xl bg-[#F8FBFF] p-3">
                  رضا المشاركات (منفصل): {satisfaction.average ? `${satisfaction.average}/5 (${satisfaction.count})` : '—'}
                </div>
              </div>

              {impact.hasSufficientData && (() => {
                const totalPairs = Math.max(impact.matchedPairsCount || 0, 1);
                const improvedPct = Math.round(((impact.improvedCount || 0) / totalPairs) * 100);
                const unchangedPct = Math.round(((impact.unchangedCount || 0) / totalPairs) * 100);
                const declinedPct = Math.max(0, 100 - improvedPct - unchangedPct);
                const circ = 2 * Math.PI * 44;
                const impLen = (improvedPct / 100) * circ;
                const uncLen = (unchangedPct / 100) * circ;
                const decLen = (declinedPct / 100) * circ;
                const skills: { key: string; label: string; prePercent: number; postPercent: number; diff: number }[] =
                  Array.isArray(impact.skillBreakdown) && impact.skillBreakdown.length > 0
                    ? impact.skillBreakdown.map((sk: any) => ({
                        key: sk.axis || sk.key,
                        label: sk.axisLabel || sk.label || sk.axis || '',
                        prePercent: typeof sk.prePercent === 'number' ? sk.prePercent : 0,
                        postPercent: typeof sk.postPercent === 'number' ? sk.postPercent : 0,
                        diff: typeof sk.diff === 'number' ? sk.diff : 0,
                      }))
                    : [
                        { key: 'goal', label: 'مقصد الحصة', prePercent: impact.preAvgPercent || 0, postPercent: impact.postAvgPercent || 0, diff: impact.percentagePointDiff || 0 },
                        { key: 'priority', label: 'الأولويات', prePercent: impact.preAvgPercent || 0, postPercent: impact.postAvgPercent || 0, diff: impact.percentagePointDiff || 0 },
                        { key: 'time', label: 'زمن الحصة', prePercent: impact.preAvgPercent || 0, postPercent: impact.postAvgPercent || 0, diff: impact.percentagePointDiff || 0 },
                        { key: 'classroom', label: 'إدارة الصف', prePercent: impact.preAvgPercent || 0, postPercent: impact.postAvgPercent || 0, diff: impact.percentagePointDiff || 0 },
                      ];

                return (
                  <div className="grid gap-5 lg:grid-cols-12">
                    {/* Chart 1: Pre vs Post Skill Breakdown */}
                    <div className="lg:col-span-7 rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-extrabold text-[#0F1D4A]">
                          مقارنة الأثر القبلي مقابل البعدي لكل مهارة
                        </h4>
                        <div className="flex items-center gap-3 text-[11px] font-bold">
                          <span className="inline-flex items-center gap-1 text-[#2553EB]">
                            <span className="h-2.5 w-2.5 rounded-full bg-[#2553EB]" />
                            قبلي ({impact.preAvgPercent}٪)
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#0D9488]">
                            <span className="h-2.5 w-2.5 rounded-full bg-[#0D9488]" />
                            بعدي ({impact.postAvgPercent}٪)
                          </span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        {skills.map((sk) => (
                          <div key={sk.key} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className="text-[#0F1D4A]">{sk.label}</span>
                              <span className={sk.diff >= 0 ? 'text-[#0D9488]' : 'text-rose-600'}>
                                <bdi dir="ltr">{sk.diff > 0 ? `+${sk.diff}` : sk.diff}٪</bdi>
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="w-8 text-[10px] font-bold text-[#526591]">قبلي</span>
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white">
                                  <div
                                    className="h-full rounded-full bg-[#2553EB] transition-all duration-500"
                                    style={{ width: `${Math.max(0, Math.min(100, sk.prePercent))}%` }}
                                  />
                                </div>
                                <span className="w-9 text-left font-mono text-[10px] font-bold text-[#2553EB]">
                                  {sk.prePercent}٪
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="w-8 text-[10px] font-bold text-[#526591]">بعدي</span>
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white">
                                  <div
                                    className="h-full rounded-full bg-[#0D9488] transition-all duration-500"
                                    style={{ width: `${Math.max(0, Math.min(100, sk.postPercent))}%` }}
                                  />
                                </div>
                                <span className="w-9 text-left font-mono text-[10px] font-bold text-[#0D9488]">
                                  {sk.postPercent}٪
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Chart 2: Donut Chart of Matched Pair Outcomes */}
                    <div className="lg:col-span-5 rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-5 flex flex-col items-center justify-between gap-4">
                      <h4 className="self-start text-sm font-extrabold text-[#0F1D4A]">
                        توزيع نتائج الأزواج ({impact.matchedPairsCount})
                      </h4>
                      <div className="relative h-36 w-36">
                        <svg viewBox="0 0 110 110" className="h-full w-full -rotate-90">
                          <circle cx="55" cy="55" r="44" fill="none" stroke="#E6EFFC" strokeWidth="14" />
                          {impLen > 0 && (
                            <circle
                              cx="55"
                              cy="55"
                              r="44"
                              fill="none"
                              stroke="#0D9488"
                              strokeWidth="14"
                              strokeDasharray={`${impLen} ${circ}`}
                              strokeDashoffset={0}
                            />
                          )}
                          {uncLen > 0 && (
                            <circle
                              cx="55"
                              cy="55"
                              r="44"
                              fill="none"
                              stroke="#2553EB"
                              strokeWidth="14"
                              strokeDasharray={`${uncLen} ${circ}`}
                              strokeDashoffset={-impLen}
                            />
                          )}
                          {decLen > 0 && (
                            <circle
                              cx="55"
                              cy="55"
                              r="44"
                              fill="none"
                              stroke="#D97706"
                              strokeWidth="14"
                              strokeDasharray={`${decLen} ${circ}`}
                              strokeDashoffset={-(impLen + uncLen)}
                            />
                          )}
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                          <span className="text-xl font-extrabold text-[#0F1D4A]">{improvedPct}٪</span>
                          <span className="text-[10px] font-bold text-[#0D9488]">تحسّن</span>
                        </div>
                      </div>
                      <div className="grid w-full grid-cols-3 gap-2 text-center text-[11px] font-bold">
                        <div className="rounded-xl bg-white p-2 border border-emerald-200">
                          <span className="block text-[#0D9488]">تحسّن</span>
                          <span className="text-sm text-[#0F1D4A]">
                            {impact.improvedCount} ({improvedPct}٪)
                          </span>
                        </div>
                        <div className="rounded-xl bg-white p-2 border border-blue-200">
                          <span className="block text-[#2553EB]">ثبات</span>
                          <span className="text-sm text-[#0F1D4A]">
                            {impact.unchangedCount} ({unchangedPct}٪)
                          </span>
                        </div>
                        <div className="rounded-xl bg-white p-2 border border-amber-200">
                          <span className="block text-amber-700">تراجع</span>
                          <span className="text-sm text-[#0F1D4A]">
                            {impact.declinedCount} ({declinedPct}٪)
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
              <p className="text-sm leading-relaxed text-[#4B5D8A]">
                خطة الأسبوع المحفوظة: {roster.filter((p: any) => p.savedStations.includes('week_plan')).length} من {roster.length} • استجابات المتابعة: {overview.followupsCount}.
              </p>
              {/* Executive Summary */}
              <div className={`rounded-2xl border border-[#2553EB]/20 bg-gradient-to-l from-[#EEF4FF] to-[#F0FDFA] p-5 ${aiSummary && reportKey === summaryKey ? '' : 'no-print'}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#0F1D4A]">
                    <Sparkles className="h-4 w-4 text-[#2553EB]" />
                    <span>الملخص التنفيذي الموجه لمديرة المدرسة (بوصلة AI)</span>
                  </div>
                  <button
                    type="button"
                    disabled={aiLoading || !roster.length}
                    onClick={handleGenerateExecutiveSummary}
                    className="no-print inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#2553EB] border border-[#2553EB]/25 hover:bg-[#2553EB] hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                    <span>{aiLoading ? 'جارٍ الصياغة...' : '✨ توليد ملخص تنفيذي ذكي'}</span>
                  </button>
                </div>
                {aiSummary && reportKey === summaryKey ? (
                  <div><p className="mt-2 text-xs text-[#526591]">{summarySource}</p><p className="mt-3 text-sm leading-loose text-[#0F1D4A]">{aiSummary}</p></div>
                ) : (
                  <p className="mt-2 text-xs text-[#526591]">
                    {roster.length ? 'راجعي الملخص مع الأرقام أعلاه قبل طباعة التقرير.' : 'يتاح الملخص بعد انضمام أول مشاركة.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: CERTIFICATES ==================== */}
        {tab === 'certs' && (
          <div className="space-y-4">
            <SessionNotice school={school} roster={roster} now={serverTime}
              edit={() => { reviewSession.current = true; setTab('settings'); }} />
            <div className="studio-card rounded-3xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#0F1D4A]">سياسة إصدار شهادات الحضور</h2>
                <p className="text-xs text-[#526591]">
                  {isDemo ? 'تتطلب الشهادة التجريبية إكمال الخطوات الثماني.' : 'يتطلب الإصدار إكمال الخطوات الثماني واعتماد الحضور وحلول تاريخ اللقاء.'}
                  {school.cert_policy === 'auto' ? ' تظهر الشهادة تلقائيًا للمشاركة المستحقة عند فتح الختام.' : ' أصدري الشهادات يدويًا من هذه الصفحة.'}
                  {closingLocked && ' افتحي الختام للسماح بالإصدار.'}
                </p>
              </div>
              <div className="grid w-full grid-cols-2 rounded-2xl bg-[#EEF4FF] p-1 sm:flex sm:w-auto">
                <button
                  type="button"
                  disabled={updatingSession || school.cert_policy === 'auto'}
                    aria-pressed={school.cert_policy === 'auto'}
                    onClick={() => handleQuickUpdate({ cert_policy: 'auto' })}
                  className={`rounded-xl px-4 py-2 text-xs font-bold ${
                    school.cert_policy === 'auto' ? 'bg-[#2553EB] text-white' : 'text-[#4B5D8A]'
                  }`}
                >
                  {isDemo ? 'إصدار تجريبي تلقائي' : 'إصدار تلقائي بعد اعتماد الحضور'}
                </button>
                <button
                  type="button"
                  disabled={updatingSession || school.cert_policy === 'manual'}
                    aria-pressed={school.cert_policy === 'manual'}
                    onClick={() => handleQuickUpdate({ cert_policy: 'manual' })}
                  className={`rounded-xl px-4 py-2 text-xs font-bold ${
                    school.cert_policy === 'manual' ? 'bg-[#0D9488] text-white' : 'text-[#4B5D8A]'
                  }`}
                >
                  اعتماد يدوي من المدرّبة
                </button>
              </div>
            </div>

            <div className="studio-card rounded-3xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-bold text-[#0F1D4A]">حالة الشهادات</h3>
                {roster.some((p: any) => p.certificate)
                  ? <CertificateListDownload slug={school.slug} pin={pin} delimiter={csvDelimiter} />
                  : <p className="text-sm text-slate-600">يتاح كشف الأرقام عند إصدار أول شهادة سارية.</p>}
                {confirmedWithoutCertCount > 0 && (
                  <button
                    type="button"
                    disabled={bulkBusy || dateBlocked || closingLocked || certificateBusy}
                    onClick={handleBulkIssueCerts}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2553EB] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1D44C8] disabled:opacity-60"
                  >
                    <Award className="h-4 w-4" />
                    <span>إصدار الشهادات للمستحقات ({confirmedWithoutCertCount})</span>
                  </button>
                )}
              </div>
              {bulkMsg && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-900">
                  {bulkMsg}
                </div>
              )}
              <CertificateRoster key={school.id} roster={roster}>
                {(p) => {
                  const cert = p.certificate;
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE5F2] bg-white p-4"
                    >
                      <div>
                        <p className="break-words font-bold text-[#0F1D4A]">{p.display_name}</p>
                        <p className="text-sm text-[#46597b]">
                          {cert
                            ? `سارية (إصدار ${cert.version || 1}) • رمز التحقق: ${cert.verify_code}`
                            : p.has_certificate_history ? 'الشهادة السابقة ملغاة'
                            : p.attendance_status === 'absent' ? 'لم يثبت حضورها'
                            : !p.workshop_complete ? 'بانتظار إكمال الورشة'
                            : p.attendance_status === 'pending' ? 'أكملت الورشة وبانتظار اعتماد الحضور'
                            : dateBlocked ? 'اكتملت الخطوات واعتمد الحضور. بانتظار تاريخ اللقاء.'
                            : closingLocked ? 'اكتملت الخطوات واعتمد الحضور. بانتظار فتح الختام.'
                            : 'اكتملت الخطوات واعتمد الحضور'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {cert ? (
                          <>
                            <button type="button" aria-expanded={viewCert === cert.id}
                              className="rounded-xl bg-teal-700 px-3 py-2 text-sm font-bold text-white"
                              onClick={() => setViewCert(viewCert === cert.id ? '' : cert.id)}>
                              {viewCert === cert.id ? 'إغلاق الشهادة' : 'عرض وتنزيل'}
                            </button>
                            <Link
                              to={`/verify/${cert.verify_code}`}
                              target="_blank"
                              className="rounded-xl border border-[#0D9488] px-3 py-1.5 text-xs font-bold text-[#0D9488] hover:bg-[#F0FDFA]"
                            >
                              فتح التحقق
                            </Link>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`سيُلغى الرقم ${cert.verify_code} وتصدر شهادة جديدة باسم ${p.display_name}. هل تريدين إعادة الإصدار؟`)) return;
                                setActionError('');
                                try {
                                  setCertificateBusy(true);
                                  await api.revokeCertificate(slug, pin, cert.id, {
                                    reason: 'إعادة إصدار من لوحة المدرّبة',
                                    reissue: true,
                                  });
                                  await loadOverview(pin);
                                  setBulkMsg(`تم إلغاء الإصدار السابق وإصدار نسخة جديدة لـ ${p.display_name} ✓`);
                                  soundEngine.playTick();
                                } catch (err: any) {
                                  setActionError(err?.message || 'تعذر إعادة إصدار الشهادة.');
                                } finally { setCertificateBusy(false); }
                              }}
                              disabled={p.attendance_status !== 'confirmed' || certificateBusy || bulkBusy}
                              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>إعادة إصدار</span>
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              setActionError('');
                              try {
                                setCertificateBusy(true);
                                if (p.attendance_status === 'absent' && !window.confirm(`لم يثبت حضور ${p.display_name}. هل راجعتِ السجل وتريدين تأكيد حضورها وإصدار شهادة؟`)) return;
                                if (p.has_certificate_history && !window.confirm(`سبق إلغاء شهادة ${p.display_name}. هل تريدين اعتماد الحضور وإصدار رقم جديد؟`)) return;
                                await api.updatePresenterParticipant(slug, pin, p.id, { attendanceStatus: 'confirmed', issueCertificate: true });
                                await loadOverview(pin);
                                soundEngine.playSuccess();
                              } catch (err: any) {
                                setActionError(err?.message || 'تعذر إصدار الشهادة للمشاركة.');
                              } finally { setCertificateBusy(false); }
                            }}
                            disabled={!p.workshop_complete || closingLocked || dateBlocked || certificateBusy || bulkBusy}
                            className="min-h-11 rounded-xl bg-[#2553EB] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1D44C8] disabled:cursor-default disabled:bg-slate-100 disabled:text-slate-600"
                          >
                            {!p.workshop_complete ? 'لم تكتمل الخطوات' : closingLocked ? 'بانتظار الختام' : dateBlocked ? 'بانتظار تاريخ اللقاء' : p.attendance_status === 'confirmed' ? 'إصدار شهادة الحضور' : 'تأكيد الحضور وإصدار الشهادة'}
                          </button>
                        )}
                      </div>
                      {cert && viewCert === cert.id && (
                        <div className="w-full">
                          <IssuedCertificate school={school} certificate={cert}/>
                        </div>
                      )}
                    </div>
                  );
                }}
              </CertificateRoster>
            </div>
          </div>
        )}

        {/* ==================== TAB 5: FACILITATOR EXECUTION PROOF («إثبات تنفيذ الورشة») ==================== */}
        {tab === 'proof' && (
          <div className="space-y-6">
            <div className="no-print studio-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#0F1D4A]">إثبات تنفيذ الورشة لمدرّبة البرنامج</h2>
                <p className="mt-1 text-xs text-[#526591]">
                  وثيقة مستقلة عن شهادات حضور المعلمات؛ مرتبطة حصريًا بالمدة الفعلية للورشة ({durationLabel(school.duration_minutes)})
                  وعدد الحاضرات المعتمد حضورهن حاليًا ({confirmedCount} معلمة) دون أي تضخيم أو أختام مفتعلة.
                </p>
              </div>
              <button
                type="button"
                disabled={issuingProof || !proofAllowed}
                onClick={handleIssueExecutionProof}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2553EB] px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-[#1D44C8] disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>
                  {issuingProof
                    ? 'جارٍ الإصدار...'
                    : executionProof
                    ? 'تحديث وإعادة إصدار إثبات التنفيذ'
                    : 'إصدار إثبات تنفيذ الورشة الآن'}
                </span>
              </button>
            </div>

            {!proofAllowed && (
              <div className="no-print rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
                {needsDate && <button className="me-3 font-bold underline" onClick={() => setTab('settings')}>أضيفي تاريخ انعقاد الورشة</button>}
                {futureDate && <span className="me-3">يتاح إثبات التنفيذ في تاريخ انعقاد الورشة بتوقيت الرياض.</span>}
                {!confirmedCount && <button className="font-bold underline" onClick={() => setTab('roster')}>اعتمدي حضور مشاركة واحدة على الأقل</button>}
              </div>
            )}
            {proofError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
                {proofError}
              </div>
            )}

            {executionProof ? (
              <div className="space-y-4">
                <div className="no-print flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy('proof-link', `${window.location.origin}/verify/${executionProof.verify_code}`)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F2] bg-white px-3.5 py-2 text-xs font-bold text-[#0F1D4A] hover:border-[#2553EB]"
                  >
                    {copiedKey === 'proof-link' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedKey === 'proof-link' ? 'تم نسخ رابط التحقق ✓' : 'نسخ رابط التحقق'}</span>
                  </button>
                  <Link
                    to={`/verify/${executionProof.verify_code}`}
                    target="_blank"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#0D9488] bg-white px-3.5 py-2 text-xs font-bold text-[#0D9488] hover:bg-[#F0FDFA]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>فتح صفحة التحقق</span>
                  </Link>
                  <button
                    type="button"
                    disabled={downloadingProof || !proofQrUrl}
                    onClick={handleDownloadProof}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E] disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{downloadingProof ? 'جارٍ الحفظ...' : 'تحميل PNG'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1D4A] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E293B]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>طباعة PDF</span>
                  </button>
                </div>

                <div
                  ref={proofRef}
                  className="print-sheet mx-auto max-w-3xl rounded-3xl border-2 border-[#2553EB]/25 bg-white p-8 sm:p-10 shadow-xl print:flex print:min-h-[195mm] print:flex-col print:justify-between print:p-[12mm]"
                >
                  <div className="border-b border-[#DCE5F2] pb-5 text-center space-y-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF3FF] px-4 py-1 text-xs font-bold text-[#2553EB]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>{isDemo ? 'نموذج تجريبي لإثبات التنفيذ' : 'إثبات تنفيذ برنامج تدريبي'}</span>
                    </span>
                    <h3 className="text-2xl sm:text-3xl font-extrabold text-[#0F1D4A]">
                      {executionProof.workshop_title}
                    </h3>
                    <p className="text-sm font-bold text-[#0D9488]">{executionProof.school_name}</p>
                  </div>

                  <div className="my-6 space-y-3 text-center text-sm sm:text-base leading-relaxed text-[#334155]">
                    <p>
                      تشهد هذه الوثيقة الرقمية القابلة للتحقق بتنفيذ الورشة التفاعلية المذكورة أعلاه من قِبل:
                    </p>
                    <p className="text-xl sm:text-2xl font-extrabold text-[#0F1D4A]">
                      أ. {executionProof.presenter_name}
                    </p>
                    <p className="text-xs font-bold text-[#526591]">({executionProof.presenter_role})</p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3 rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-4 text-center text-xs sm:text-sm">
                    <div>
                      <span className="block text-[#526591]">المدة الفعلية</span>
                      <strong className="mt-1 block text-base text-[#0F1D4A]">
                        {durationLabel(executionProof.duration_minutes)}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[#526591]">الحاضرات المعتمد حضورهن</span>
                      <strong className="mt-1 block text-base text-[#0D9488]">
                        {executionProof.approved_attendance_count} معلمة
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[#526591]">تاريخ الانعقاد</span>
                      <strong className="mt-1 block text-base text-[#0F1D4A]">
                        {executionProof.session_date || '—'}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#DCE5F2] pt-5">
                    <div className="text-right space-y-1">
                      {executionProof.principal_name && (
                        <>
                          <p className="text-xs font-bold text-[#526591]">مديرة المدرسة</p>
                          <p className="text-sm font-extrabold text-[#0F1D4A]">أ. {executionProof.principal_name}</p>
                        </>
                      )}
                      <p className="mt-2 font-mono text-[11px] font-bold text-[#2553EB]">
                        رمز التحقق: {executionProof.verify_code}
                      </p>
                    </div>
                    {proofQrUrl && (
                      <div className="flex flex-col items-center">
                        <img
                          src={proofQrUrl}
                          alt="رمز التحقق من إثبات التنفيذ"
                          className="h-24 w-24 rounded-xl border border-[#DCE5F2] p-1 bg-white"
                        />
                        <span className="mt-1 text-[10px] font-bold text-[#526591]">امسحي للتحقق الرقمي</span>
                        <Link
                          to={`/verify/${executionProof.verify_code}`}
                          target="_blank"
                          className="no-print mt-1.5 inline-flex items-center gap-1 rounded-lg border border-[#2553EB]/30 bg-[#EBF3FF] px-2.5 py-1 text-[11px] font-bold text-[#2553EB] hover:bg-[#2553EB] hover:text-white transition"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>افتحي رابط التحقق</span>
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="studio-card rounded-3xl p-10 text-center text-sm text-[#526591]">
                سيظهر إثبات التنفيذ هنا بعد إصداره.
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 5: SCHOOL IDENTITY + WHATSAPP INVITE & QR POSTER + GUIDE ==================== */}
        {tab === 'settings' && (
          <div className="space-y-6">
            {/* WhatsApp Ready Invite & Downloadable QR Poster */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="no-print lg:col-span-7 studio-card rounded-3xl p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Share2 className="h-5 w-5 text-[#2553EB]" />
                  <h2 className="text-lg font-bold text-[#0F1D4A]">بطاقة الدعوة الجاهزة للواتساب</h2>
                </div>
                <textarea
                  aria-label="نص دعوة الورشة"
                  readOnly
                  rows={9}
                  value={whatsappInviteText}
                  className="w-full rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-4 text-right text-xs sm:text-sm leading-relaxed text-[#0F1D4A]"
                />
                <button
                  type="button"
                  onClick={() => handleCopy('wa', whatsappInviteText)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0F766E]"
                >
                  {copiedKey === 'wa' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copiedKey === 'wa' ? 'تم نسخ رسالة الواتساب ✓' : 'نسخ رسالة الدعوة لقروب المدرسة'}</span>
                </button>
              </div>

              {/* Downloadable QR Poster */}
              <div className="lg:col-span-5 studio-card rounded-3xl p-6 space-y-4 flex flex-col items-center print:border-0 print:bg-white print:p-0 print:shadow-none">
                <div
                  ref={posterRef}
                  className="print-sheet w-full rounded-2xl border-2 border-[#DCE5F2] bg-gradient-to-b from-[#F4F8FF] to-white p-6 text-center space-y-3 print:flex print:min-h-[242mm] print:flex-col print:items-center print:justify-center print:gap-3 print:p-[10mm] print:[&>h3]:text-4xl print:[&>p]:text-lg print:[&>span]:text-2xl"
                >
                  <p className="text-xs font-bold text-[#0D9488]">{school.school_name}</p>
                  <h3 className="text-xl font-bold text-[#0F1D4A]">{school.workshop_title}</h3>
                  <p className="text-xs font-semibold text-[#526591]">
                    {school.presenter_role}: أ. {school.presenter_name}
                  </p>
                  <p className="text-xs text-[#526591]">{isDemo && 'دعوة تجريبية • '}{school.session_date && school.session_date + ' • '}{durationLabel(school.duration_minutes)}</p>
                  {qrPosterUrl && (
                    <img
                      src={qrPosterUrl}
                      alt="بوستر رمز الانضمام"
                      className="mx-auto h-40 w-40 rounded-2xl border border-[#DCE5F2] bg-white p-2 shadow-sm print:h-[75mm] print:w-[75mm] print:shadow-none"
                    />
                  )}
                  <p className="text-xs font-bold text-[#526591]">امسحي الرمز بكاميرا الجوال للانضمام</p>
                  <span className="inline-block rounded-xl bg-[#2553EB] px-4 py-1.5 font-mono text-base font-bold text-white">
                    {school.join_code}
                  </span>
                </div>

                <div className="no-print w-full space-y-2">
                  <Link
                    to={`/s/${school.slug}`}
                    target="_blank"
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#0D9488] bg-[#F0FDFA] px-4 py-2 text-xs font-bold text-[#0D9488] hover:bg-[#0D9488] hover:text-white transition"
                  >
                    <ExternalLink className="h-4 w-4" />
                    <span>افتحي رابط الورشة مباشرة</span>
                  </Link>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={downloadingPoster || !qrPosterUrl}
                      onClick={handleDownloadPoster}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#2553EB] px-3 py-2 text-xs font-bold text-white hover:bg-[#1D44C8] disabled:opacity-60"
                    >
                      <Download className="h-4 w-4" />
                      <span>{downloadingPoster ? 'جارٍ...' : 'تحميل صورة PNG'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#0F1D4A] px-3 py-2 text-xs font-bold text-white hover:bg-[#1E293B]"
                    >
                      <Printer className="h-4 w-4" />
                      <span>حفظ / طباعة PDF</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Editable School Identity Form */}
            <form onSubmit={handleSaveSettings} className="no-print studio-card rounded-3xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#0F1D4A]">تخصيص هوية المدرسة وبيانات الشهادة</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="setting-title" className="block text-xs font-bold text-[#526591]">عنوان الورشة</label>
                  <input id="setting-title" required maxLength={180} value={settingsForm.workshop_title || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, workshop_title: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3.5 py-2.5 text-sm font-semibold" />
                </div>
                <div>
                  <label htmlFor="setting-school_name" className="block text-xs font-bold text-[#526591]">اسم المدرسة</label>
                  <input
                    type="text"
                    id="setting-school_name" required
                    value={settingsForm.school_name || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, school_name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="setting-presenter_name" className="block text-xs font-bold text-[#526591]">اسم المدرّبة</label>
                  <input
                    type="text"
                    id="setting-presenter_name" required
                    value={settingsForm.presenter_name || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, presenter_name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="setting-presenter_role" className="block text-xs font-bold text-[#526591]">صفة المدرّبة في الشهادة</label>
                  <input
                    type="text"
                    id="setting-presenter_role" required
                    value={settingsForm.presenter_role || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, presenter_role: e.target.value })}
                    placeholder="إعداد وتقديم / تقديم / تنفيذ"
                    className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="setting-principal_name" className="block text-xs font-bold text-[#526591]">اسم مديرة المدرسة</label>
                  <input
                    type="text"
                    id="setting-principal_name"
                    value={settingsForm.principal_name || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, principal_name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="setting-session_date" className="block text-xs font-bold text-[#526591]">تاريخ انعقاد الورشة (يظهر في الشهادة)</label>
                  <input
                    type="date"
                    id="setting-session_date"
                    value={settingsForm.session_date || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, session_date: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="setting-duration_minutes" className="block text-xs font-bold text-[#526591]">المدة الفعلية (بالدقائق)</label>
                  <input
                    type="text" inputMode="numeric" dir="ltr"
                    id="setting-duration_minutes" required
                    value={settingsForm.duration_minutes ?? ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, duration_minutes: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#DCE5F2] px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>
              </div>
              <p className="text-sm text-slate-700">سجّلي مدة الورشة كاملة بالدقائق. تظهر هذه البيانات على الشهادات الجديدة فقط.</p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold text-emerald-700" role="status">{settingsSavedMsg}</span>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="rounded-xl bg-[#2553EB] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#1D44C8] disabled:opacity-60"
                >
                  {savingSettings ? 'جارٍ الحفظ...' : 'حفظ بيانات الهوية'}
                </button>
              </div>
            </form>

            {/* 45-Minute Presenter Guide */}
            <div className="no-print studio-card rounded-3xl p-6">
              <h2 className="text-lg font-bold text-[#0F1D4A] mb-4">دليل المدرّبة لإدارة الـ ٤٥ دقيقة</h2>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {PRESENTER_GUIDE_TIMELINE.map((item) => (
                  <div key={item.stage} className="rounded-2xl border border-[#DCE5F2] bg-[#F8FBFF] p-3.5">
                    <span className="text-xs font-bold text-[#2553EB]">{item.time}</span>
                    <p className="mt-0.5 text-sm font-bold text-[#0F1D4A]">{item.stage}</p>
                    <p className="mt-1 text-xs text-[#526591] leading-relaxed">{item.action}</p>
                  </div>
                ))}
              </div>
              <details className="mt-5 rounded-2xl border border-[#DCE5F2] p-4">
                <summary className="cursor-pointer font-bold">نماذج المخرجات وأسئلة المراجعة</summary>
                <dl className="mt-4 space-y-4 text-sm leading-relaxed text-[#33456B]">
                  <div><dt className="font-bold">هدف ودليل تعلم</dt><dd>«تحدد الطالبة الفكرة الرئيسة لفقرة جديدة وتستشهد بعبارة منها». اطلبي بطاقة خروج فردية تتضمن الفكرة والشاهد. راجعي مع المعلمة مدى تغطية الفكرة للنص وصلة الشاهد بها.</dd></div>
                  <div><dt className="font-bold">قرار أولوية</dt><dd>إذا بقيت ١٥ دقيقة ونصف الصف يحتاج للممارسة، يمكن إبقاء تدريب موجه قصير وفحص فردي، وتأجيل تزيين البطاقات. اسألي عن المعلومة التي غيّرت القرار وطريقة التحقق من أثره.</dd></div>
                  <div><dt className="font-bold">خطة زمنية معدّلة</dt><dd>مثال لحصة من ٤٥ دقيقة: ٤ للتهيئة، ٨ للنمذجة، ١٠ لممارسة موجّهة، ١٢ لمستقلة، ٥ للتحقق والختام، ٣ للانتقالات، و٣ للهامش. إذا زادت الانتقالات دقيقتين يمكن أخذ الدقيقتين من الهامش. راجعي المجموع والدليل المتبقي على تعلم كل طالبة.</dd></div>
                  <div><dt className="font-bold">عبارة وروتين صفي</dt><dd>«حددن الأدوار أولًا، ثم تبدأن المهمة عند الإشارة». جرّبن تعيين الأدوار، ثم توزيع الأدوات، ثم بدء المهمة. اسألي ما الذي ستلاحظه المعلمة لتعرف أن الانتقال أصبح أوضح.</dd></div>
                </dl>
              </details>
              <details className="mt-3 rounded-2xl border border-[#DCE5F2] p-4">
                <summary className="cursor-pointer font-bold">مفتاح القياسين ودليل المناقشة للمدرّبة</summary>
                <p className="my-3 text-sm text-[#526591]">استخدمي شاشة العرض الجماعي أمام القاعة. ناقشي التعليل بعد إرسال القياس البعدي.</p>
                {[{ title: 'القياس القبلي', questions: PRE_ASSESSMENT_QUESTIONS }, { title: 'القياس البعدي', questions: POST_ASSESSMENT_QUESTIONS }].map(({title, questions}) => (
                  <div key={title} className="mt-4">
                    <h3 className="text-sm font-bold">{title}</h3>
                    <ol className="mt-2 space-y-2 text-sm text-[#33456B]">
                      {questions.map(q => <li key={q.id}><b dir="ltr">{q.id}</b> · <b>{q.correctKey}</b> — {q.explanation}</li>)}
                    </ol>
                  </div>
                ))}
              </details>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
