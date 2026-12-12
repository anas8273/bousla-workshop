import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, X, Send, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { soundEngine } from '../lib/sound';

const QUICK_PROMPTS = [
  'كيف أضبط الحديث الجانبي عند الانتقال للعمل الجماعي؟',
  'اقترحي توزيعًا مرنًا لحصة مدتها ٤٥ دقيقة',
  'كيف أحوّل هدفًا عامًا إلى هدف قابل للملاحظة؟',
];

export const BouslaAIFloating: React.FC<{ stage?: string; lifted?: boolean }> = ({ stage, lifted = false }) => {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<{ role: 'ai' | 'user'; text: string }[]>([
    {
      role: 'ai',
      text: 'أهلًا بكِ! أنا «أ. مرام — بوصلة AI». اختاري سؤالًا سريعًا أو اكتبي أي موقف صفي وسأقترح عليكِ خطوة عملية فورية.',
    },
  ]);

  const logRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus({ preventScroll: true });
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); triggerRef.current?.focus(); }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [open, messages, loading]);

  const ask = async (q: string) => {
    const cleaned = q.trim();
    if (!cleaned || loading) return;
    soundEngine.playTick();
    setMessages((m) => [...m, { role: 'user', text: cleaned }]);
    setQuestion('');
    setLoading(true);
    try {
      const res = await api.aiAsk({ question: cleaned, stage });
      setMessages((m) => [...m, { role: 'ai', text: res.source === 'smart-local' ? 'من دليل الورشة: ' + res.answer : res.answer }]);
      soundEngine.playSuccess();
    } catch {
      setQuestion(cleaned);
      setMessages((m) => [
        ...m,
        {
          role: 'ai',
          text: 'تعذّر إرسال السؤال. تحققي من اتصالك ثم أعيدي المحاولة.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`no-print fixed left-4 sm:left-5 z-50 ${lifted ? 'bottom-[calc(1.125rem+env(safe-area-inset-bottom))] max-sm:flex max-sm:flex-col max-sm:items-end sm:bottom-22' : 'bottom-5'}`}>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.94 }}
            id="guide-panel" role="dialog" aria-label="الموجّهة التربوية" className="mb-3 flex max-h-[calc(100dvh-10rem)] w-[min(380px,calc(100vw-2rem))] flex-col overflow-y-auto rounded-3xl border border-[#DCE5F2] bg-white/98 shadow-2xl backdrop-blur-xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between bg-gradient-to-l from-[#2553EB] to-[#0D9488] px-4 py-3 text-white">
              <div className="flex items-center gap-2.5">
                <img
                  src="/media/guide-maram.jpg"
                  alt="بوصلة AI"
                  className="h-9 w-9 rounded-full border-2 border-white object-cover"
                />
                <div className="leading-tight">
                  <p className="text-sm font-bold">بوصلة AI — الموجّهة الذكية</p>
                  <p className="text-[11px] text-sky-100">موجّهتكِ الذكية للتطوير المهني</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => { setOpen(false); triggerRef.current?.focus(); }}
                aria-label="إغلاق بوصلة AI"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Messages */}
            <div role="log" ref={logRef} aria-live="polite" className="min-h-16 max-h-64 overflow-y-auto space-y-2.5 p-4 bg-[#F8FBFF]">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed ${
                    msg.role === 'ai'
                      ? 'bg-white border border-[#DCE5F2] text-[#0F1D4A] shadow-xs'
                      : 'bg-[#2553EB] text-white mr-6'
                  }`}
                >
                  {msg.text}
                </div>
              ))}
              {loading && (
                <div className="flex items-center gap-2 text-xs font-bold text-[#2553EB] px-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>بوصلة AI تفكر في أنسب خطوة صفية...</span>
                </div>
              )}
            </div>

            {/* Quick Prompt Chips */}
            <div className="flex flex-wrap gap-1.5 border-t border-[#E6EFFC] bg-white px-3 py-2">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp} disabled={loading}
                  type="button"
                  onClick={() => ask(qp)}
                  className="rounded-full border border-[#2553EB]/25 bg-[#F4F8FF] px-2.5 py-1 text-[11px] font-bold text-[#2553EB] hover:bg-[#2553EB] hover:text-white transition"
                >
                  {qp}
                </button>
              ))}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(question);
              }}
              className="flex items-center gap-2 border-t border-[#E6EFFC] bg-white p-3"
            >
              <input
                type="text"
                ref={inputRef} aria-label="سؤالك عن الورشة" maxLength={900}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="اكتبي سؤالك التربوي هنا..."
                className="luxury-input min-w-0 flex-1 rounded-xl px-3 py-2 text-xs sm:text-sm"
              />
              <button
                type="submit" aria-label="إرسال السؤال"
                disabled={loading || !question.trim()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2553EB] text-white hover:bg-[#1D44C8] disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Glowing Pill Button (compact circular icon on mobile so it never occludes buttons!) */}
      <button
        type="button"
        onClick={() => {
          soundEngine.playTick();
          setOpen((v) => !v);
        }}
        ref={triggerRef} aria-expanded={open} aria-controls="guide-panel"
        aria-label="اسألي بوصلة AI"
        title="اسألي بوصلة AI"
        className="inline-flex h-12 w-12 sm:h-auto sm:w-auto sm:min-h-[48px] items-center justify-center gap-2 rounded-full bg-gradient-to-l from-[#2553EB] to-[#0D9488] sm:px-5 sm:py-2.5 text-sm font-bold text-white shadow-xl shadow-[#2553EB]/35 transition hover:scale-105"
      >
        <Sparkles className="h-5 w-5 sm:h-4 sm:w-4 text-amber-300" />
        <span className="hidden sm:inline">اسألي بوصلة AI</span>
      </button>
    </div>
  );
};
