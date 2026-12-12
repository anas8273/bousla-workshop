import { useMotionPaused, toggleMotion } from '../lib/motionPreference';
import { durationLabel } from '../lib/durationLabel';
import { useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  Award,
  Clock,
  Compass,
  Lock,
  Map,
  Pause,
  Play,
  UserCog,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from '../lib/sound';
import { MaramWelcome, type WelcomePlayer } from './MaramWelcome';
import { ar, StationPreview, stationTitles } from './StationPreview';
import { dial, mark } from './CompassArt';
import './MaramWelcome.css';

interface SunlitVideoCurtainProps {
  title: string;
  subtitle: string;
  schoolName?: string;
  schoolSlug?: string;
  presenterLabel?: string;
  principalName?: string;
  sessionDate?: string;
  sessionMode?: 'open' | 'live';
  durationMinutes?: number;
  isDemo?: boolean;
  returningName?: string;
  onViewCertificate?: () => void;
  onEnter: () => void;
}

const steps = [
  'اختاري التحدّي الذي تواجهينه في صفّك وأجيبي عن القياس القبلي.',
  'حدّدي هدفًا للدرس، ورتّبي المهام ووزّعي الوقت وجرّبي قرارًا صفّيًا.',
  'قارني نتيجتك بعد الورشة، ثم احفظي خطة لحصّتك القادمة.',
  'راجعي حالة الحضور، وعند إصدار الشهادة ستجدين رقمها وملفّاتها هنا.',
];

export function SunlitVideoCurtain({
  title,
  subtitle,
  schoolName,
  schoolSlug,
  presenterLabel,
  principalName,
  sessionDate,
  sessionMode,
  durationMinutes,
  isDemo,
  returningName,
  onViewCertificate,
  onEnter,
}: SunlitVideoCurtainProps) {
  const reduce = useReducedMotion();
  const paused = useMotionPaused();
  const [muted, mute] = useState(soundEngine.isMuted());
  const [station, select] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const player = useRef<WelcomePlayer>(null);
  const action = returningName ? 'استكملي الورشة' : schoolSlug ? 'ابدئي الورشة' : 'دخول الورشة';
  const [role, presenter] = presenterLabel?.split(/:\s*/, 2) ?? [];
  const date =
    sessionDate && Number.isFinite(Date.parse(sessionDate))
      ? new Date(sessionDate).toLocaleDateString('ar-SA-u-ca-gregory-nu-arab', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'Asia/Riyadh',
        })
      : '';
  const play = () => player.current?.open();
  const enter = () => {
    dialog.current?.close();
    soundEngine.playSuccess();
    onEnter();
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  function open(index: number | null) {
    select(index);
    soundEngine.playTick();
    dialog.current?.showModal();
    dialog.current?.scrollTo(0, 0);
  }
  return (
    <div className={`compass-entry${paused || reduce ? ' still' : ''}`} dir="rtl">
      <div className="landing">
        <div className="wash" aria-hidden="true" />
        <header className="wide mast">
          <div className="brand">
            {mark}
            <div>{schoolName || 'البوصلة التربوية'}</div>
          </div>
          <nav className="nav">
            <a
              className="navLink"
              href="#stations"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('railHd')?.focus({ preventScroll: true });
                document
                  .getElementById('stations')
                  ?.scrollIntoView({ behavior: paused || reduce ? 'instant' : 'smooth' });
              }}
            >
              محطات الورشة
            </a>
            <button type="button" className="navLink" onClick={() => open(null)}>
              ماذا ستنجزين؟
            </button>
          </nav>
          <div className="leftNav">
            <div className="tools">
              {!reduce && (
                <button
                  type="button"
                  className="ib"
                  title={paused ? 'تشغيل الحركة' : 'إيقاف الحركة'}
                  aria-label={paused ? 'تشغيل الحركة' : 'إيقاف الحركة'}
                  onClick={toggleMotion}
                >
                  {paused ? <Play /> : <Pause />}
                </button>
              )}
              <button
                type="button"
                className="ib"
                title={muted ? 'تشغيل المؤثرات الصوتية' : 'كتم المؤثرات الصوتية'}
                aria-label={muted ? 'تشغيل المؤثرات الصوتية' : 'كتم المؤثرات الصوتية'}
                onClick={() => mute(soundEngine.toggleMute())}
              >
                {muted ? <VolumeX /> : <Volume2 />}
              </button>
              {!schoolSlug && (
                <Link className="ib" to="/owner" aria-label="إدارة المنصة" title="إدارة المنصة">
                  <Lock />
                </Link>
              )}
            </div>
            <Link
              className="coachBtn"
              to={schoolSlug ? `/presenter/${schoolSlug}` : '/presenter'}
              aria-label="مدخل المدرّبة"
            >
              <UserCog className="icon" />
              <span>مدخل المدرّبة</span>
            </Link>
          </div>
        </header>
        <main className="wide hero">
          <div className="copy">
            <div className="eyebrow">
              <i />
              {isDemo
                ? 'معاينة تجريبية'
                : sessionMode === 'live'
                  ? 'ورشة مباشرة للمعلمات'
                  : 'ورشة تفاعلية للمعلمات'}
              {durationMinutes ? (
                <>
                  <span />
                  <Clock className="icon" />
                  {durationLabel(durationMinutes)}
                </>
              ) : null}
              {date && <em>{date}</em>}
            </div>
            <h1>
              {title.trim() === 'البوصلة التربوية' ? (
                <>
                  البوصلة <b>التربوية</b>
                </>
              ) : (
                title
              )}
            </h1>
            <p className="sub">{subtitle}</p>
            <p className="hook">
              {returningName ? (
                <>
                  أهلًا بعودتكِ، {returningName}
                  <br />
                  يمكنكِ متابعة رحلتكِ من حيث توقّفتِ.
                </>
              ) : (
                <>
                  بقيت دقيقتان على الجرس.
                  <br />
                  كيف تعرفين ما تعلّمته كل طالبة؟
                </>
              )}
            </p>
            <div className="heroActs">
              <button type="button" className="btn prime" onClick={enter}>
                <Compass className="icon" />
                {action}
              </button>
              <button type="button" className="watch" onClick={play}>
                <Play className="icon" />
                ترحيب مرام <bdi dir="ltr">٠:١٩</bdi>
              </button>
            </div>
            {onViewCertificate && (
              <button type="button" className="second certificateEntry" onClick={onViewCertificate}>
                <Award size={21} />
                عرض شهادتي وتنزيلها
              </button>
            )}
            {(presenterLabel || principalName) && (
              <div className="credits">
                {presenterLabel && (
                  <div>
                    <span>{presenter ? role : 'تقديم'}</span>
                    <strong>{presenter || presenterLabel}</strong>
                  </div>
                )}
                {principalName && (
                  <div>
                    <span>مديرة المدرسة</span>
                    <strong>{principalName}</strong>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="visual">
            <div className="arrangement">
              <div className="rings">{dial}</div>
              <div className="breeze" aria-hidden="true">
                {Array.from({ length: 13 }, (_, i) => (
                  <i
                    key={i}
                    style={
                      {
                        '--x': `${(i * 71 + 3) % 97}%`,
                        '--y': `${(i * 67 + 12) % 82}%`,
                        '--delay': `${-i * 0.69}s`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>
              <div className="person">
                <img
                  src="/media/maram-presenter.webp"
                  alt="مرام، المرشدة الافتراضية، تحمل جهازًا عليه بوصلة"
                  width="1024"
                  height="1536"
                  fetchPriority="high"
                />
              </div>
              <button type="button" className="callout" aria-label="عرض ترحيب مرام بالفيديو" onClick={play}>
                <span className="wave">
                  {[12, 25, 18, 32, 22, 10].map((v, i) => (
                    <i key={i} style={{ height: v, animationDelay: `${-i * 0.23}s` }} />
                  ))}
                </span>
                <span>
                  <b>أ. مرام</b>مرشدتكِ الافتراضية
                </span>
              </button>
            </div>
          </div>
        </main>
      </div>
      <section className="wide stations" id="stations" aria-labelledby="railHd">
        <div className="rail">
          <h2 id="railHd" tabIndex={-1}>
            أربع محطات <span>لحصّتكِ القادمة</span>
          </h2>
          <button type="button" className="link" onClick={() => open(null)}>
            <Map className="icon" />
            خريطة الرحلة
          </button>
        </div>
        <div className="cards">
          {stationTitles.map((name, i) => (
            <button type="button" key={name} className="station" onClick={() => open(i)}>
              <span className={`art art${i}`} aria-hidden="true" />
              <span className="stationCaption">
                <strong>{name}</strong>
                <small>
                  جرّبي <ArrowLeft size={16} />
                </small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <dialog
        ref={dialog}
        aria-labelledby="trial-title"
        onClose={() => select(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="modalHd">
          <h2 id="trial-title">{station === null ? 'خريطة الرحلة' : stationTitles[station]}</h2>
          <button type="button" className="ib" aria-label="إغلاق" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        {station === null ? (
          <>
            <ol className="roadmap">
              {steps.map((step, i) => (
                <li key={i}>
                  <span>{ar(i + 1)}</span>
                  {step}
                </li>
              ))}
            </ol>
            {sessionMode === 'live' && <p>تفتح المدرّبة محطات الجلسة المباشرة بالتتابع.</p>}
            <div className="actions">
              <button type="button" className="btn" onClick={enter}>
                {action}
              </button>
              <button type="button" className="link" onClick={() => open(0)}>
                جرّبي أول محطة
              </button>
            </div>
          </>
        ) : (
          <StationPreview
            key={station}
            index={station}
            next={() => open((station + 1) % 4)}
            enter={enter}
            action={action}
          />
        )}
      </dialog>
      <MaramWelcome player={player} />
    </div>
  );
}
