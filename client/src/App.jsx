import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { useStore } from './store.js';
import StartPage from './components/StartPage.jsx';
import Projects from './components/Home.jsx';
import Studio from './components/Studio.jsx';
import AuthModal from './components/AuthModal.jsx';
import AdminModal from './components/AdminModal.jsx';
import AIPanel from './components/AIPanel.jsx';
import ExportModal from './components/ExportModal.jsx';
import PublishModal from './components/PublishModal.jsx';
import OpenModal from './components/OpenModal.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import ShortcutsModal from './components/ShortcutsModal.jsx';
import AudioPanel from './components/AudioPanel.jsx';
import CurveEditor from './components/CurveEditor.jsx';
import ProjectDetail from './components/ProjectDetail.jsx';
import ProfilePage from './components/ProfilePage.jsx';
import MessagesModal from './components/MessagesModal.jsx';

function useHashRoute() {
  const read = () => (window.location.hash || '#/').replace(/^#/, '') || '/';
  const [path, setPath] = useState(read);
  useEffect(() => {
    const onChange = () => setPath(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return path;
}

function Toast() {
  const toast = useStore((s) => s.toastMessage);
  if (!toast) return null;
  const Icon = toast.type === 'error' ? XCircle : toast.type === 'success' ? CheckCircle2 : toast.type === 'warn' ? AlertTriangle : Info;
  return (
    <div className="toast-wrap">
      <div className={`toast ${toast.type || 'info'}`}><Icon />{toast.message}</div>
    </div>
  );
}

function Modals() {
  const modals = useStore((s) => s.modals);
  return (
    <>
      {modals.auth ? <AuthModal /> : null}
      {modals.admin ? <AdminModal /> : null}
      {modals.ai ? <AIPanel /> : null}
      {modals.export || modals.render ? <ExportModal /> : null}
      {modals.publish ? <PublishModal /> : null}
      {modals.open ? <OpenModal /> : null}
      {modals.settings ? <SettingsModal /> : null}
      {modals.shortcuts ? <ShortcutsModal /> : null}
      {modals.audio ? <AudioPanel /> : null}
      {modals.curve ? <CurveEditor /> : null}
      {modals.messages ? <MessagesModal /> : null}
    </>
  );
}

export default function App() {
  const route = useHashRoute();
  const bootstrap = useStore((s) => s.bootstrap);
  const autosaveNow = useStore((s) => s.autosaveNow);
  const booted = useStore((s) => s.booted);
  const dirty = useStore((s) => s.dirty);
  const setUI = useStore((s) => s.setUI);
  const openingProject = useStore((s) => s.openingProject);
  const [routeLoading, setRouteLoading] = useState(false);
  const firstRoute = useRef(true);

  // Brief branded loading screen + busy cursor on every page transition.
  useEffect(() => {
    if (firstRoute.current) { firstRoute.current = false; return undefined; }
    setRouteLoading(true);
    const timer = setTimeout(() => setRouteLoading(false), 750);
    return () => clearTimeout(timer);
  }, [route]);

  useEffect(() => {
    document.body.classList.toggle('is-loading', Boolean(routeLoading || openingProject));
    return () => document.body.classList.remove('is-loading');
  }, [routeLoading, openingProject]);

  useEffect(() => {
    bootstrap().finally(() => setUI({ booted: true }));
  }, [bootstrap, setUI]);

  useEffect(() => {
    const id = setInterval(() => autosaveNow(), 15000);
    return () => clearInterval(id);
  }, [autosaveNow]);

  useEffect(() => {
    const beforeUnload = (event) => {
      if (!useStore.getState().dirty) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);

  if (!booted) {
    return (
      <div className="app" style={{ display: 'grid', placeItems: 'center' }}>
        <div className="col" style={{ alignItems: 'center', gap: 12 }}>
          <span className="spinner" />
          <span className="eyebrow">Booting Vidnimator</span>
        </div>
      </div>
    );
  }

  const isStudio = route.startsWith('/studio');
  const isDetail = route.startsWith('/project/');
  const isProfile = route.startsWith('/u/');
  const isProjects = route.startsWith('/projects') && !isDetail;

  return (
    <div className="app">
      <div className="route-layer" key={isStudio ? 'studio' : isDetail ? `detail-${route}` : isProfile ? `profile-${route}` : isProjects ? 'projects' : 'start'}>
        {isStudio ? <Studio />
          : isDetail ? <ProjectDetail id={decodeURIComponent(route.slice('/project/'.length))} />
          : isProfile ? <ProfilePage username={decodeURIComponent(route.slice('/u/'.length))} />
          : isProjects ? <Projects /> : <StartPage />}
      </div>
      {routeLoading ? (
        <div className="route-loading" aria-live="polite">
          <div className="route-loading-card">
            <span className="loader-ring" />
            <span className="route-loading-title">VID<b>NIMATOR</b></span>
            <span className="route-loading-sub">
              {isStudio ? 'Opening the studio…' : isDetail ? 'Loading project preview…' : isProfile ? 'Loading profile…' : isProjects ? 'Loading PROJECTS…' : 'Loading start page…'}
            </span>
            <span className="route-loading-bar"><i /></span>
          </div>
        </div>
      ) : null}
      <Modals />
      <Toast />
    </div>
  );
}
