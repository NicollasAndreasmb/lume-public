/**
 * Arquivo: Home.tsx
 *
 * Objetivo:
 * Painel inicial (agenda do dia, atalhos recentes).
 *
 * Nota: a seção "Precisa da sua atenção" existiu aqui como uma lista fixa
 * (mock, com nomes fabricados) e foi removida — mostrar informação
 * fabricada como se fosse real é pior do que não mostrar nada. Uma versão
 * real dependeria de uma regra de "pendência" (o que conta como pendente,
 * prazo, etc.) ainda não confirmada com a clínica — ver
 * docs/LUME-CONTEXTO-PRODUTO.md. Quando essa regra existir, a seção volta
 * a partir de dados reais, no mesmo espírito de "Hoje" e "Continue de onde
 * parou" abaixo.
 *
 * Links:
 * - ver src/services/appointments.ts ("Hoje", a partir de agenda real)
 * - ver src/services/patients.ts e src/services/sessions.ts (dados reais
 *   usados pela saudação e por "Continue de onde parou")
 */

import { useEffect, useState } from 'react';
import type { View, Patient, Profile } from '../types';
import { listPatients } from '../services/patients';
import { listRecentSessionsForProfessional, type RecentSessionSummary } from '../services/sessions';
import { listAppointments, type AppointmentSummary } from '../services/appointments';
import { greetingForHour } from '../lib/format';
import { avatarColorFor } from '../lib/avatarColor';
import { ClockIcon, PlusIcon, ChevronRightIcon } from '../components/Icons';

interface HomeProps {
  profile: Profile | null;
  onNavigate: (v: View, patient?: Patient) => void;
  onNewSession: () => void;
}

function isHappeningNow(appt: AppointmentSummary): boolean {
  const start = new Date(appt.scheduledAt).getTime();
  const end = start + appt.durationMinutes * 60_000;
  const now = Date.now();
  return appt.status === 'agendado' && now >= start && now < end;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: '0.07em',
        textTransform: 'uppercase',
        color: 'var(--muted)',
        marginBottom: 12,
      }}
    >
      {children}
    </div>
  );
}

export default function Home({ profile, onNavigate, onNewSession }: HomeProps) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [recentSessions, setRecentSessions] = useState<RecentSessionSummary[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(true);
  const [todayAppointments, setTodayAppointments] = useState<AppointmentSummary[]>([]);
  const [loadingToday, setLoadingToday] = useState(true);

  useEffect(() => {
    if (!profile) return;
    Promise.all([listPatients(), listRecentSessionsForProfessional(profile.id, 3)])
      .then(([patientList, recent]) => {
        setPatients(patientList);
        setRecentSessions(recent);
      })
      .catch(() => setRecentSessions([]))
      .finally(() => setLoadingRecent(false));
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setDate(tomorrowStart.getDate() + 1);

    listAppointments({
      from: todayStart.toISOString(),
      to: tomorrowStart.toISOString(),
      professionalId: profile.role === 'aplicador' ? profile.id : undefined,
    })
      .then(setTodayAppointments)
      .catch(() => setTodayAppointments([]))
      .finally(() => setLoadingToday(false));
  }, [profile]);

  const dateStr = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const dateFormatted = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
  const firstName = profile?.fullName.split(' ')[0] ?? '';
  const greeting = greetingForHour(new Date().getHours());

  return (
    <div style={{ maxWidth: 780, margin: '0 auto', padding: '36px 32px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: 36,
        }}
      >
        <div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>{dateFormatted}</div>
          <h1 style={{ fontSize: 22, fontWeight: 400, color: 'var(--fg)', fontFamily: "'Lora', serif", margin: 0 }}>
            {greeting}{firstName ? `, ${firstName}` : ''}.
          </h1>
        </div>
        <button
          onClick={onNewSession}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 14px',
            background: 'var(--primary)',
            color: 'white',
            border: 'none',
            borderRadius: 5,
            fontSize: 13,
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <PlusIcon size={13} />
          Novo atendimento
        </button>
      </div>

      {/* Hoje */}
      <section style={{ marginBottom: 32 }}>
        <SectionTitle>Hoje</SectionTitle>
        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 7,
            overflow: 'hidden',
          }}
        >
          {loadingToday ? (
            <div style={{ padding: '20px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              Carregando…
            </div>
          ) : todayAppointments.length === 0 ? (
            <div style={{ padding: '20px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              Nenhum atendimento agendado para hoje.
            </div>
          ) : (
            todayAppointments.map((appt, i) => {
              const now = isHappeningNow(appt);
              const p = patients.find(pt => pt.id === appt.patientId);
              const time = new Date(appt.scheduledAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
              return (
                <div
                  key={appt.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    padding: '12px 16px',
                    borderBottom: i < todayAppointments.length - 1 ? '1px solid var(--border-light)' : 'none',
                    gap: 16,
                    background: now ? 'var(--primary-light)' : 'transparent',
                    opacity: appt.status === 'cancelado' ? 0.55 : 1,
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: now ? 'var(--primary)' : 'var(--fg-2)',
                      width: 44,
                      flexShrink: 0,
                    }}
                  >
                    {time}
                  </div>
                  {now && (
                    <div
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: 'var(--primary)',
                        flexShrink: 0,
                      }}
                    />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 14,
                        fontWeight: 500,
                        color: 'var(--fg)',
                        cursor: p ? 'pointer' : 'default',
                      }}
                      onClick={() => { if (p) onNavigate('patient-profile', p); }}
                      role={p ? 'button' : undefined}
                      tabIndex={p ? 0 : undefined}
                      onKeyDown={e => {
                        if (p && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          onNavigate('patient-profile', p);
                        }
                      }}
                    >
                      {appt.patientName}
                    </span>
                    <span style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 10 }}>
                      {appt.durationMinutes} min · {appt.professionalName}
                      {appt.status === 'cancelado' ? ' · Cancelado' : appt.status === 'falta' ? ' · Falta' : ''}
                    </span>
                  </div>
                  {now && (
                    <button
                      onClick={onNewSession}
                      style={{
                        padding: '5px 12px',
                        background: 'var(--primary)',
                        color: 'white',
                        border: 'none',
                        borderRadius: 4,
                        fontSize: 12,
                        fontWeight: 500,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      Iniciar registro
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Continue de onde parou */}
      <section>
        <SectionTitle>Continue de onde parou</SectionTitle>
        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 7,
            overflow: 'hidden',
          }}
        >
          {loadingRecent ? (
            <div style={{ padding: '20px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              Carregando…
            </div>
          ) : recentSessions.length === 0 ? (
            <div style={{ padding: '20px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              Nenhum atendimento registrado ainda.
            </div>
          ) : (
            recentSessions.map((item, i) => {
              const p = patients.find(pt => pt.id === item.patientId);
              const avatarColor = avatarColorFor(item.patientId);
              return (
                <button
                  key={item.id}
                  onClick={() => { if (p) onNavigate('patient-profile', p); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    width: '100%',
                    padding: '11px 16px',
                    background: 'none',
                    border: 'none',
                    borderBottom: i < recentSessions.length - 1 ? '1px solid var(--border-light)' : 'none',
                    gap: 12,
                    cursor: p ? 'pointer' : 'default',
                    textAlign: 'left',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                >
                  <div
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      background: `${avatarColor}1F`,
                      color: avatarColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      fontWeight: 600,
                      flexShrink: 0,
                    }}
                  >
                    {p?.initials}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>{item.patientName}</div>
                    <div
                      style={{
                        fontSize: 12.5,
                        color: 'var(--muted)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.programs}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, color: 'var(--muted)', flexShrink: 0 }}>
                      <ClockIcon size={11} /> {item.date}
                    </span>
                    <ChevronRightIcon size={14} />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
