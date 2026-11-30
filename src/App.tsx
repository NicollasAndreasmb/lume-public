/**
 * Arquivo: App.tsx
 *
 * Objetivo:
 * Componente raiz: dono da sessão, do perfil do usuário logado e da
 * navegação entre telas.
 *
 * Responsabilidades:
 * - detectar sessão (login/logout) e o evento PASSWORD_RECOVERY, e reagir
 *   a cada um (tela de login, tela de nova senha, ou o app autenticado);
 * - carregar o profile (nome/papel/clínica) assim que há sessão;
 * - encerrar a sessão por inatividade (useIdleLogout);
 * - comportamento de teclado de todos os modais (useModalKeyboard) e avisos
 *   de confirmação (<Toaster />), montados uma única vez aqui;
 * - roteamento simples por estado (View), sem router — trocar `view`
 *   troca qual componente é renderizado dentro de <main>. As únicas duas
 *   exceções são lidas direto de window.location.pathname, não do estado
 *   `view` (ver resolvePathContext()): /setup/new-clinic (ferramenta
 *   interna de cadastro de clínica, sem exigir sessão) e /c/:slug
 *   (contexto cosmético da clínica na tela de login — nunca um mecanismo
 *   de segurança, ver src/services/clinics.ts#getClinicPublicInfo).
 *
 * Links:
 * - ver src/services/auth.ts (signIn/signOut, verificação de identidade)
 * - ver src/services/clinics.ts (getClinicPublicInfo, contexto de /c/:slug)
 * - ver src/lib/useIdleLogout.ts (logout automático por inatividade)
 * - ver src/views/SetNewPassword.tsx (tela acionada pelo evento PASSWORD_RECOVERY)
 * - ver src/views/NewClinicSetup.tsx (tela de /setup/new-clinic)
 * - ver src/components/Nav.tsx (consome `view`/`profile` para navegação)
 * - ver src/components/AccessibilityMenu.tsx (montado fora do roteamento
 *   por estado, disponível em toda tela)
 */

import { lazy, Suspense, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { View, Patient, Profile } from './types';
import { supabase } from './lib/supabase';
import { getProfile, signOut } from './services/auth';
import { getClinicPublicInfo } from './services/clinics';
import { useIdleLogout } from './lib/useIdleLogout';
import { useModalKeyboard } from './lib/useModalKeyboard';
import Nav from './components/Nav';
import AccessibilityMenu from './components/AccessibilityMenu';
import Toaster from './components/Toaster';

// Cada tela vira o próprio chunk (import() dinâmico) em vez de entrar no
// bundle principal — como a navegação é por estado, sem router, e só uma
// tela é renderizada por vez, isso evita que todo usuário baixe o código
// de todas as telas (ex.: Reports/PatientProfile) logo no primeiro load.
const Login = lazy(() => import('./views/Login'));
const NewClinicSetup = lazy(() => import('./views/NewClinicSetup'));
const SetNewPassword = lazy(() => import('./views/SetNewPassword'));
// Telas do app autenticado: além do lazy(), são pré-carregadas em segundo
// plano logo após o login (prefetchAppViews) — o primeiro load continua
// leve, e a troca de tela não espera mais o download do código, só os dados.
const appViewLoaders = {
  home: () => import('./views/Home'),
  patients: () => import('./views/Patients'),
  patientProfile: () => import('./views/PatientProfile'),
  newSession: () => import('./views/NewSession'),
  objectives: () => import('./views/Objectives'),
  agenda: () => import('./views/Agenda'),
  supervision: () => import('./views/Supervision'),
  reports: () => import('./views/Reports'),
  settings: () => import('./views/Settings'),
};
const Home = lazy(appViewLoaders.home);
const Patients = lazy(appViewLoaders.patients);
const PatientProfile = lazy(appViewLoaders.patientProfile);
const NewSession = lazy(appViewLoaders.newSession);
const Objectives = lazy(appViewLoaders.objectives);
const Agenda = lazy(appViewLoaders.agenda);
const Supervision = lazy(appViewLoaders.supervision);
const Reports = lazy(appViewLoaders.reports);
const Settings = lazy(appViewLoaders.settings);

function prefetchAppViews(): void {
  // Falha de rede aqui não importa: o lazy() tenta de novo ao abrir a tela.
  Object.values(appViewLoaders).forEach(load => load().catch(() => {}));
}

function LoadingScreen() {
  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg)',
        color: 'var(--muted)',
        fontSize: 13.5,
      }}
    >
      Carregando…
    </div>
  );
}

/** slug em /c/:slug, se presente — só contexto cosmético (ver cabeçalho). */
function slugFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/c\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default function App() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [view, setView] = useState<View>('home');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [showNewSession, setShowNewSession] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [urlClinicName, setUrlClinicName] = useState<string | null>(null);

  useEffect(() => {
    const slug = slugFromPath(window.location.pathname);
    if (!slug) return;
    getClinicPublicInfo(slug)
      .then(info => setUrlClinicName(info?.name ?? null))
      .catch(() => setUrlClinicName(null));
  }, []);

  // Depois de autenticado, corrige a URL para o slug real da própria
  // clínica (cosmético — o slug da URL nunca influencia o que é carregado).
  useEffect(() => {
    if (!profile?.clinicSlug) return;
    const currentSlug = slugFromPath(window.location.pathname);
    if (currentSlug !== profile.clinicSlug) {
      window.history.replaceState(null, '', `/c/${profile.clinicSlug}`);
    }
  }, [profile]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setCheckingSession(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      setSession(newSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setProfile(null);
      return;
    }
    getProfile(session.user.id)
      .then(setProfile)
      .catch(() => setProfile(null));
  }, [session]);

  // Sem interação por 20 min, a sessão é encerrada mesmo que o token ainda
  // pudesse ser renovado automaticamente — ver src/lib/useIdleLogout.ts.
  useIdleLogout(!!session, () => signOut());
  useModalKeyboard();

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(prefetchAppViews, 1500);
    return () => clearTimeout(timer);
  }, [session]);

  const navigate = (v: View, patient?: Patient) => {
    if (patient) setSelectedPatient(patient);
    setShowNewSession(false);
    setView(v);
  };

  const handleNewSession = () => {
    setShowNewSession(true);
  };

  const renderView = () => {
    if (showNewSession && profile) {
      return (
        <NewSession
          onClose={() => setShowNewSession(false)}
          patient={selectedPatient}
          profile={profile}
        />
      );
    }

    switch (view) {
      case 'home':
        return <Home profile={profile} onNavigate={navigate} onNewSession={handleNewSession} />;
      case 'patients':
        return (
          <Patients
            profile={profile}
            onSelectPatient={p => {
              setSelectedPatient(p);
              setView('patient-profile');
            }}
          />
        );
      case 'patient-profile':
        return selectedPatient ? (
          <PatientProfile
            patient={selectedPatient}
            profile={profile}
            onBack={() => setView('patients')}
            onNewSession={handleNewSession}
            onPatientUpdated={setSelectedPatient}
          />
        ) : (
          <Patients
            profile={profile}
            onSelectPatient={p => {
              setSelectedPatient(p);
              setView('patient-profile');
            }}
          />
        );
      case 'objectives':
        return <Objectives profile={profile} />;
      case 'agenda':
        return <Agenda profile={profile} />;
      case 'supervision':
        return <Supervision profile={profile} />;
      case 'reports':
        return <Reports profile={profile} />;
      case 'settings':
        return <Settings profile={profile} />;
      default:
        return <Home profile={profile} onNavigate={navigate} onNewSession={handleNewSession} />;
    }
  };

  // Ferramenta interna de cadastro de clínica: não exige sessão (não há
  // admin ainda para a clínica nova) e não passa pelo resto do roteamento.
  const screen = window.location.pathname.startsWith('/setup/new-clinic') ? (
    <Suspense fallback={<LoadingScreen />}>
      <NewClinicSetup />
    </Suspense>
  ) : checkingSession ? (
    <LoadingScreen />
  ) : passwordRecovery ? (
    <Suspense fallback={<LoadingScreen />}>
      <SetNewPassword onDone={() => setPasswordRecovery(false)} />
    </Suspense>
  ) : !session ? (
    <Suspense fallback={<LoadingScreen />}>
      <Login clinicName={urlClinicName} />
    </Suspense>
  ) : (
    <div style={{ display: 'flex', height: '100%', background: 'var(--bg)', overflow: 'hidden' }}>
      <Nav
        view={view}
        onNavigate={navigate}
        onLogout={signOut}
        profile={profile}
      />
      <main className="app-main" style={{ flex: 1, overflow: 'auto', minWidth: 0 }}>
        <Suspense fallback={<LoadingScreen />}>
          {/* key={view} remonta a cada troca de tela, retriggerando a animação
              lume-view-in (ver src/index.css) — sem isso a mesma <div> seria
              reaproveitada e a animação só rodaria uma vez, no primeiro load. */}
          <div key={showNewSession ? 'new-session' : view} className="view-fade-in">
            {renderView()}
          </div>
        </Suspense>
      </main>
    </div>
  );

  // AccessibilityMenu fica fora do roteamento por estado de propósito —
  // precisa estar disponível em toda tela, incluindo Login, sem remontar
  // (e perder o popup aberto) a cada troca de `view`.
  return (
    <>
      {screen}
      <AccessibilityMenu />
      <Toaster />
    </>
  );
}
