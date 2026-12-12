// A browser can block access to sessionStorage even before the sign-in form renders.
// Keep the existing tab scope. Never fall back to localStorage for staff sessions.
export function readTabSession(key: string) {
  try { return sessionStorage.getItem(key) ?? null; }
  catch { return null; }
}

export function saveTabSession(key: string, value: string) {
  try { sessionStorage.setItem(key, value); }
  catch { throw new Error('تعذّر حفظ جلسة الدخول في هذا المتصفح. افتحي الرابط في متصفح يسمح بحفظ بيانات الموقع.'); }
}

export function clearTabSession(key: string) {
  try { sessionStorage.removeItem(key); }
  catch { /* Always allow the application to clear its current session. */ }
}
