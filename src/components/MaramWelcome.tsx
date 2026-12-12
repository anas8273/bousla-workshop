import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { X } from 'lucide-react';

export interface WelcomePlayer {
  open: () => void;
}

export function MaramWelcome({ player }: { player: Ref<WelcomePlayer> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'ready' | 'loading' | 'error' | 'paused'>('ready');
  const stop = () => {
    const media = video.current;
    if (!media) return;
    media.pause();
    media.removeAttribute('src');
    media.load();
  };
  useEffect(() => {
    const media = video.current;
    const pause = () => media?.pause();
    const suspend = () => {
      if (document.hidden) pause();
    };
    window.addEventListener('pagehide', pause);
    document.addEventListener('visibilitychange', suspend);
    return () => {
      pause();
      window.removeEventListener('pagehide', pause);
      document.removeEventListener('visibilitychange', suspend);
    };
  }, []);

  // Keep play() in the original tap. Waiting for fetch() first loses the mobile user gesture.
  function play() {
    const media = video.current;
    if (!media) return;
    setStatus('loading');
    media.src = '/media/maram-welcome.mp4';
    media.play().catch((error) => {
      if (!dialog.current?.open || error.name === 'AbortError') return;
      setStatus(error.name === 'NotAllowedError' ? 'paused' : 'error');
    });
  }
  useImperativeHandle(player, () => ({
    open() {
      dialog.current?.showModal();
      play();
    },
  }));

  return (
    <dialog
      ref={dialog}
      className="welcome"
      aria-labelledby="maram-title"
      onClose={stop}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="modalHd">
        <h2 id="maram-title">ترحيب أ. مرام</h2>
        <button type="button" aria-label="إغلاق الفيديو" className="ib" onClick={() => dialog.current?.close()}>
          <X />
        </button>
      </div>
      <video
        ref={video}
        playsInline
        controls
        preload="none"
        poster="/media/guide-maram-480.webp"
        aria-label="ترحيب مرام بالصوت والصورة"
        onPlaying={() => setStatus('ready')}
        onError={(e) => {
          if (e.currentTarget.hasAttribute('src')) setStatus('error');
        }}
      >
        <track kind="captions" src="/media/maram-welcome.ar.vtt" srcLang="ar" label="العربية" default />
      </video>
      {status === 'loading' && <p role="status">جارٍ تحميل الفيديو…</p>}
      {status === 'paused' && <p role="status">اضغطي على زر التشغيل داخل الفيديو لسماع مرام.</p>}
      {status === 'error' && (
        <div role="status">
          تعذّر تشغيل الفيديو. يمكنكِ متابعة الورشة أو{' '}
          <button type="button" className="link" onClick={play}>
            إعادة المحاولة
          </button>
          <p>في أربع محطات، ستختارين هدف الدرس وترتّبين الأولويات وتوزّعين الوقت وتتدرّبين على موقف صفّي.</p>
        </div>
      )}
    </dialog>
  );
}
