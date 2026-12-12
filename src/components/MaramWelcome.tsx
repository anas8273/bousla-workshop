import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Play, X } from 'lucide-react';
import './MaramWelcome.css';

/** The asset host sends the whole MP4. A temporary local URL keeps the native player seekable. */
export function MaramWelcome() {
  const [fullLength, setFullLength] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const videoRef = useRef<HTMLVideoElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (!attempt) {
      if (returnFocus.current) triggerRef.current?.focus({ preventScroll: true });
      returnFocus.current = false;
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    closeRef.current?.focus({ preventScroll: true });
    const request = new AbortController();
    let objectUrl: string | undefined;
    async function playFilm() {
      try {
        const res = await fetch('/media/maram-welcome.mp4', { signal: request.signal });
        if (!res.ok) throw new Error('Intro film unavailable');
        const file = await res.blob();
        if (request.signal.aborted || !video) return;
        objectUrl = URL.createObjectURL(file);
        video.src = objectUrl;
        setStatus('ready');
        if (!document.hidden) await video.play();
      } catch (error) {
        if (request.signal.aborted) return;
        if (error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name)) return;
        setStatus('error');
      }
    }
    const pause = () => video.pause();
    const onVisibility = () => { if (document.hidden) pause(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', pause);
    void playFilm();
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', pause);
      request.abort();
      video.pause();
      video.removeAttribute('src');
      video.load();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attempt]);

  const play = () => {
    setStatus('loading');
    setAttempt(previous => previous + 1);
  };
  const close = () => {
    returnFocus.current = true;
    setAttempt(0);
  };

  return (
    <figure className="maram-stage" aria-label="أ. مرام، مرشدتكِ الافتراضية في الورشة">
      {attempt ? (
        <div className="maram-player" onKeyDown={event => {
          if (event.key === 'Escape' && !document.fullscreenElement) close();
        }}>
          <div className="maram-player-bar">
            <strong>ترحيب أ. مرام</strong>
            <button ref={closeRef} type="button" onClick={close} aria-label="إغلاق فيديو مرام"><X size={18} aria-hidden="true" /></button>
          </div>
          <div className="maram-player-screen">
            <video ref={videoRef} playsInline controls={status === 'ready'}
              preload="none" poster="/media/guide-maram-480.webp" aria-label="ترحيب مرام بالصوت والصورة"
              onError={e => { if (e.currentTarget.hasAttribute('src') && e.currentTarget.error) setStatus('error'); }}>
              <track kind="captions" src="/media/maram-welcome.ar.vtt" srcLang="ar" label="العربية" default />
            </video>
            {status === 'loading' && <p role="status" className="maram-player-message">جارٍ تحميل ترحيب مرام…</p>}
            {status === 'error' && <div className="maram-player-message">
              <p role="status">تعذّر تحميل الفيديو. يمكنكِ متابعة الورشة أو إعادة المحاولة.</p>
              <button type="button" onClick={play}>إعادة المحاولة</button>
            </div>}
          </div>
        </div>
      ) : (
        <>
          <div className={`maram-portrait${fullLength ? ' is-full' : ''}`}>
            <img src="/media/maram-presenter.webp" width="1024" height="1536" fetchPriority="high"
              alt="مرام تحمل لوحًا عليه بوصلة، وترتدي حجابًا فضيًا وعباءة كحلية مطرّزة." />
          </div>
          <button className="maram-framing" type="button" aria-pressed={fullLength}
            onClick={() => setFullLength(value => !value)}>
            {fullLength ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
            <span>{fullLength ? 'تقريب الصورة' : 'عرض مرام كاملة'}</span>
          </button>
          <figcaption className="maram-signature">
            <div><span className="maram-name">أ. مرام</span><span className="maram-role">مرشدتكِ الافتراضية</span></div>
            <button ref={triggerRef} type="button" onClick={play} className="maram-listen">
              <Play size={16} fill="currentColor" aria-hidden="true" /> شاهدي ترحيب مرام
            </button>
          </figcaption>
        </>
      )}
    </figure>
  );
}
