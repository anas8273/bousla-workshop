import { useMotionPaused } from './lib/motionPreference';
import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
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
      <Compass className="mx-auto h-9 w-9 animate-spin text-[#2553EB]" />
      <p className="text-sm font-bold text-[#526591]">جارٍ التحميل...</p>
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
    </main>;
  }
}

export const App: React.FC = () => {
  const paused = useMotionPaused();
  React.useEffect(() => {
    document.documentElement.classList.toggle('motion-paused', paused);
    return () => document.documentElement.classList.remove('motion-paused');
  }, [paused]);
  return (
    <MotionConfig reducedMotion={paused ? 'always' : 'user'}><RouteErrorBoundary><BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/s/:slug" element={<WorkshopPage />} />
          <Route path="/presenter" element={<PresenterDashboard />} />
          <Route path="/presenter/:slug" element={<PresenterDashboard />} />
          <Route path="/projector/:slug" element={<ProjectorView />} />
          <Route path="/verify/:code" element={<VerifyCertificatePage />} />
          <Route path="/owner" element={<OwnerDashboard />} />
          <Route path="*" element={<main className="mx-auto max-w-md px-5 py-20 text-center"><h1 className="text-2xl font-bold">الصفحة غير موجودة</h1><Link className="mt-4 inline-block font-bold text-[#2553EB] underline" to="/">العودة إلى دخول الورشة</Link></main>} />
        </Routes>
      </Suspense>
    </BrowserRouter></RouteErrorBoundary></MotionConfig>
  );
};

export default App;
