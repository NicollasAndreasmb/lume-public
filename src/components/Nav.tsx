/**
 * Arquivo: Nav.tsx
 *
 * Objetivo:
 * Barra de navegação lateral da aplicação — fixa em telas largas, gaveta
 * (drawer) acionada por um botão hambúrguer abaixo de 900px (ver
 * `.app-nav`/`.nav-toggle`/`.nav-backdrop` em src/index.css).
 *
 * Responsabilidades:
 * - listar as views principais e navegar entre elas;
 * - ocultar "Configurações" para aplicadores(as) (só admin/supervisor) —
 *   espelha a restrição de acesso da própria tela;
 * - mostrar nome/papel do usuário logado e o botão de logout;
 * - em telas estreitas, abrir/fechar como gaveta e fechar sozinho ao
 *   navegar ou tocar fora (backdrop) — em telas largas esse estado nunca
 *   é lido (a classe correspondente só existe dentro do media query).
 *
 * Links:
 * - ver src/App.tsx (dono do estado de navegação e do profile)
 * - ver src/views/Settings.tsx (tela cujo acesso este componente restringe)
 */

import { useState } from 'react';
import type { Profile, UserRole, View } from '../types';
import logoLume from '../imports/LOGO_LUME_Horizontal.png';
import { initialsOf } from '../lib/format';
import { WEBSITE_URL } from '../lib/website';
import {
  HomeIcon, UsersIcon, TargetIcon, BarChartIcon,
  UsersCheckIcon, SettingsIcon, CalendarIcon, MenuIcon, XIcon,
} from './Icons';

const NAV_ITEMS = [
  { id: 'home' as View, label: 'Início', Icon: HomeIcon },
  { id: 'patients' as View, label: 'Pacientes', Icon: UsersIcon },
  { id: 'agenda' as View, label: 'Agenda', Icon: CalendarIcon },
  { id: 'objectives' as View, label: 'Objetivos', Icon: TargetIcon },
  { id: 'reports' as View, label: 'Relatórios', Icon: BarChartIcon },
  { id: 'supervision' as View, label: 'Supervisão', Icon: UsersCheckIcon },
];

const PATIENT_VIEWS: View[] = ['patient-profile', 'new-session'];

// Configurações da clínica é restrito a admin/supervisor — ver perfis de
// acesso confirmados com a clínica (Settings.tsx > aba Perfis de acesso).
const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  supervisor: 'Supervisora',
  aplicador: 'Aplicador(a)',
};

interface NavProps {
  view: View;
  onNavigate: (v: View) => void;
  onLogout: () => void;
  profile: Profile | null;
}

const itemStyle = (active: boolean): React.CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  width: '100%',
  padding: '8px 18px',
  background: 'none',
  border: 'none',
  borderLeft: `2px solid ${active ? 'var(--primary)' : 'transparent'}`,
  color: active ? 'var(--primary)' : 'var(--muted)',
  fontSize: 13.5,
  fontWeight: active ? 500 : 400,
  cursor: 'pointer',
  textAlign: 'left',
  transition: 'color 0.1s, border-color 0.1s',
  letterSpacing: '0.01em',
});

export default function Nav({ view, onNavigate, onLogout, profile }: NavProps) {
  const effectiveView = PATIENT_VIEWS.includes(view) ? 'patients' : view;
  const [mobileOpen, setMobileOpen] = useState(false);

  // Abaixo de 900px o menu vira gaveta (ver .app-nav em src/index.css) —
  // navegar ou tocar fora fecha ela sozinha. Acima do breakpoint essas
  // classes/estado não têm efeito visual nenhum (menu sempre fixo/visível).
  const navigateAndClose = (v: View) => {
    onNavigate(v);
    setMobileOpen(false);
  };

  return (
    <>
      <button
        className="nav-toggle"
        onClick={() => setMobileOpen(o => !o)}
        aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
      >
        {mobileOpen ? <XIcon size={18} /> : <MenuIcon size={18} />}
      </button>
      <div className={`nav-backdrop${mobileOpen ? ' nav-open' : ''}`} onClick={() => setMobileOpen(false)} />
      <nav
        className={`no-print app-nav${mobileOpen ? ' nav-open' : ''}`}
        style={{
          width: 216,
          minWidth: 216,
          height: '100%',
          background: 'var(--surface)',
          borderRight: '1px solid var(--border)',
          display: 'flex',
          flexDirection: 'column',
          userSelect: 'none',
        }}
      >
      {/* Brand */}
      <div style={{ padding: '18px 18px 14px', borderBottom: '1px solid var(--border-light)' }}>
        <img
          src={logoLume}
          alt="L.U.M.E. — Gestão Psicopedagógica"
          style={{
            width: 128,
            height: 'auto',
            display: 'block',
            objectFit: 'contain',
          }}
        />
      </div>

      {/* Navigation */}
      <div style={{ flex: 1, padding: '10px 0', overflowY: 'auto' }}>
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = effectiveView === id;
          return (
            <button
              key={id}
              onClick={() => navigateAndClose(id)}
              style={itemStyle(active)}
              onMouseEnter={e => {
                if (!active) (e.currentTarget as HTMLElement).style.color = 'var(--fg-2)';
              }}
              onMouseLeave={e => {
                if (!active) (e.currentTarget as HTMLElement).style.color = 'var(--muted)';
              }}
            >
              <Icon size={14} />
              {label}
            </button>
          );
        })}

        {profile?.role !== 'aplicador' && (
          <>
            <div style={{ margin: '10px 16px', borderTop: '1px solid var(--border-light)' }} />

            <button
              onClick={() => navigateAndClose('settings')}
              style={itemStyle(view === 'settings')}
              onMouseEnter={e => {
                if (view !== 'settings') (e.currentTarget as HTMLElement).style.color = 'var(--fg-2)';
              }}
              onMouseLeave={e => {
                if (view !== 'settings') (e.currentTarget as HTMLElement).style.color = 'var(--muted)';
              }}
            >
              <SettingsIcon size={14} />
              Configurações
            </button>
          </>
        )}
      </div>

      {/* User */}
      <div style={{ padding: '14px 18px', borderTop: '1px solid var(--border-light)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10 }}>
          <div
            style={{
              width: 30,
              height: 30,
              background: 'var(--amber)',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              // Texto escuro: branco sobre âmbar ficava em 2,5:1 de contraste.
              color: 'var(--primary)',
              fontSize: 11,
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {profile ? initialsOf(profile.fullName) : '…'}
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                color: 'var(--fg)',
              }}
            >
              {profile?.fullName ?? 'Carregando…'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              {profile ? ROLE_LABELS[profile.role] : ''}
            </div>
            {profile?.clinicName ? (
              <div
                data-testid="nav-clinic-name"
                title={profile.clinicName}
                style={{ fontSize: 11, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {profile.clinicName}
              </div>
            ) : null}
          </div>
        </div>
        <button
          onClick={onLogout}
          style={{
            width: '100%',
            padding: '5px 0',
            background: 'none',
            border: '1px solid var(--border)',
            borderRadius: 4,
            color: 'var(--muted)',
            fontSize: 12,
            cursor: 'pointer',
            transition: 'color 0.1s, border-color 0.1s',
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.color = 'var(--fg)';
            (e.currentTarget as HTMLElement).style.borderColor = 'var(--fg-2)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.color = 'var(--muted)';
            (e.currentTarget as HTMLElement).style.borderColor = 'var(--border)';
          }}
        >
          Sair
        </button>
        <a
          href={WEBSITE_URL}
          data-testid="nav-back-to-website"
          style={{ display: 'block', marginTop: 8, textAlign: 'center', fontSize: 11.5, color: 'var(--muted)' }}
        >
          Site da L.U.M.E.
        </a>
      </div>
      </nav>
    </>
  );
}
