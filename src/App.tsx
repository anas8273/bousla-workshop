import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { HomeLink } from './components/HomeLink';
import { Compass } from 'lucide-react';
import { LandingPage } from './pages/LandingPage';
const WorkshopPage = lazy(() => import('./pages/WorkshopPage').then((m) => ({ default: m.WorkshopPage })));

const PresenterDashboard = lazy(() =>
  import('./pages/PresenterDashboard').then((m) => ({ default: m.PresenterDashboard }))
);
const ProjectorView = lazy(() =>
  import('./pages/ProjectorView').then((m) => ({ default: m.ProjectorView }))
);
const VerifyCertificatePage = lazy(() =>
  import('./pages/VerifyCertificatePage').then((m) => ({ default: m.VerifyCertificatePage }))
);
const OwnerDashboard = lazy(() =>
  import('./pages/OwnerDashboard').then((m) => ({ default: m.OwnerDashboard }))
);

const RouteFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-[#F5F9FF]">
    <div className="text-center space-y-2.5">
      <Compass aria-hidden="true" className="mx-auto h-9 w-9 animate-spin text-[#2553EB]" />
      <p role="status" className="text-sm font-bold text-[#526591]">جارٍ التحميل...</p>
    </div>
  </div>
);

class RouteErrorBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="mx-auto max-w-md px-5 py-20 text-center" role="alert">
      <h1 className="text-2xl font-bold">تعذّر عرض الصفحة</h1>
      <p className="my-4">تحققي من الاتصال وأعيدي تحميل الورشة.</p>
      <button className="rounded-xl bg-[#2553EB] px-5 py-3 font-bold text-white" onClick={() => location.reload()}>إعادة التحميل</button>
      <a href="/" className="mt-3 block p-3 text-[#2553EB] underline">العودة إلى البوابة</a>
    </main>;
  }
}

function Navigation() {
  const { pathname } = useLocation();
  React.useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);
  React.useLayoutEffect(() => {
    if (pathname !== '/') window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);

  // A new school or verification code gets a fresh component, even on browser Back.
  return (
    <RouteErrorBoundary key={pathname}>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/s/:slug" element={<WorkshopPage />} />
          <Route path="/presenter" element={<PresenterDashboard />} />
          <Route path="/presenter/:slug" element={<PresenterDashboard />} />
          <Route path="/projector/:slug" element={<ProjectorView />} />
          <Route path="/verify/:code" element={<VerifyCertificatePage />} />
          <Route path="/owner" element={<OwnerDashboard />} />
          <Route path="*" element={<main className="grid min-h-screen place-items-center p-5 text-center">
            <section className="studio-card w-full max-w-md space-y-4 rounded-3xl px-5 py-9">
              <HomeLink aria-label="البوصلة التربوية، الصفحة الرئيسية" className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EBF3FF] text-[#2553EB]">
                <Compass aria-hidden="true" className="h-7 w-7" />
              </HomeLink>
              <h1 className="text-2xl font-bold">الصفحة غير موجودة</h1>
              <p className="text-sm leading-relaxed text-[#526591]">تأكدي من رابط الدعوة أو أدخلي رمز المدرسة في الصفحة الرئيسية.</p>
              <HomeLink className="bousla-primary">العودة إلى دخول الورشة</HomeLink>
            </section>
          </main>} />
        </Routes>
      </Suspense>
    </RouteErrorBoundary>
  );
}

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user"><BrowserRouter><Navigation /></BrowserRouter></MotionConfig>
  );
};

export default App;
