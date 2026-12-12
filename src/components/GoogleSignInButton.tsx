import React, { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              shape?: 'rectangular' | 'pill';
              text?: 'signin_with' | 'continue_with' | 'signup_with';
              locale?: string;
              width?: number;
            }
          ) => void;
        };
      };
    };
  }
}

interface GoogleSignInButtonProps {
  onCredential: (credential: string) => Promise<void> | void;
  showSetupHintIfMissing?: boolean;
  label?: string;
}

let gisScriptPromise: Promise<void> | null = null;
function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gisScriptPromise) {
    gisScriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client?hl=ar';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => { gisScriptPromise = null; s.remove(); reject(new Error('تعذر تحميل خدمة جوجل.')); };
      document.head.appendChild(s);
    });
  }
  return gisScriptPromise;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  onCredential,
  showSetupHintIfMissing = false,
  label = 'أو المتابعة السريعة بحساب Google',
}) => {
  const credentialHandler = useRef(onCredential);
  useEffect(() => { credentialHandler.current = onCredential; }, [onCredential]);
  const [retry, setRetry] = useState(0);
  const btnContainerRef = useRef<HTMLDivElement | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let active = true;
    setErr('');
    api
      .getAuthConfig()
      .then((res) => {
        if (!active) return;
        setClientId(res.googleEnabled ? res.googleClientId : '');
      })
      .catch(() => {
        if (active) { setClientId(null); setErr('تعذّر الاتصال بخدمة الدخول.'); }
      });
    return () => {
      active = false;
    };
  }, [retry]);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    loadGisScript()
      .then(() => {
        if (!active || !btnContainerRef.current || !window.google?.accounts?.id) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            if (!response.credential) return;
            setBusy(true);
            setErr('');
            try {
              await credentialHandler.current(response.credential);
            } catch (e: any) {
              setErr(e?.message || 'تعذر تسجيل الدخول عبر جوجل.');
            } finally {
              setBusy(false);
            }
          },
        });
        btnContainerRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(btnContainerRef.current, {
          theme: 'outline',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          locale: 'ar',
          width: Math.min(300, btnContainerRef.current.parentElement?.clientWidth || 300),
        });
        setReady(true);
      })
      .catch(() => {
        if (active) setErr('تعذر تحميل زر الدخول عبر جوجل.');
      });
    return () => {
      active = false;
    };
  }, [clientId, retry]);

  if (err && (!ready || !clientId)) return (
    <div role="status" className="text-center text-sm text-[#526591]">
      {err} <button type="button" className="font-bold text-[#2553EB] underline" onClick={() => { setErr(''); setRetry(n => n + 1); }}>إعادة المحاولة</button>
    </div>
  );
  if (clientId === null) return null;

  if (!clientId) {
    if (!showSetupHintIfMissing) return null;
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900">
        الدخول بحساب Google غير مفعّل لهذه النسخة. يُرجى التواصل مع مسؤول المنصة لتفعيله.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col items-center justify-center">
        <div ref={btnContainerRef} className={busy ? 'opacity-60 pointer-events-none' : ''} />
        {!ready && !err && <span className="text-xs text-[#526591]">جارٍ تجهيز الدخول عبر Google...</span>}
      </div>
      {err && <p className="text-center text-xs font-bold text-rose-600">{err}</p>}
      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-[#DCE5F2]" />
        <span className="mx-3 min-w-0 text-center text-xs leading-relaxed font-bold text-[#526591]">{label}</span>
        <div className="flex-grow border-t border-[#DCE5F2]" />
      </div>
    </div>
  );
};
