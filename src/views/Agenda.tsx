/**
 * Arquivo: Agenda.tsx
 *
 * Objetivo:
 * Agenda de atendimentos — visível a todos os papéis; organizar (criar,
 * reagendar, mudar status) é restrito a admin/supervisor, espelhando a
 * policy de INSERT/UPDATE de `appointments` (ver migration).
 *
 * Responsabilidades:
 * - listar os agendamentos num período (RLS já restringe o(a) aplicador(a)
 *   ao que lhe diz respeito — ele(a) só visualiza, nunca organiza aqui), com 4 formas
 *   de visualização (Dia/Semana/Mês/Agenda — mesma lista de agendamentos,
 *   só reorganizada; nenhuma view busca dados diferentes das outras além
 *   do intervalo de datas);
 * - criar/reagendar um agendamento e mudar seu status (admin/supervisor).
 *
 * Nota: agenda é independente do registro de atendimento
 * (src/views/NewSession.tsx) — marcar um agendamento como "Concluído" aqui
 * não cria nem substitui o registro real da sessão; são conceitos
 * separados por desenho (ver cabeçalho da migration).
 *
 * Links:
 * - ver src/services/appointments.ts (listAppointments/createAppointment/
 *   updateAppointment/updateAppointmentStatus)
 * - ver src/services/patients.ts (listPatients/listAplicadores)
 * - ver src/services/audit.ts (logEvent ao organizar)
 * - ver supabase/migrations/20260911150000_create_appointments.sql
 */

import { useEffect, useState } from 'react';
import type { Profile } from '../types';
import {
  listAppointments,
  createAppointment,
  updateAppointment,
  updateAppointmentStatus,
  type AppointmentSummary,
  type AppointmentStatus,
} from '../services/appointments';
import { listPatients, listAplicadores, type AplicadorOption } from '../services/patients';
import { logEvent } from '../services/audit';
import { dateInputOf, startOfLocalDayIso } from '../lib/format';
import { ArrowLeftIcon, ChevronRightIcon, PlusIcon, XIcon, ClockIcon, EditIcon } from '../components/Icons';
import type { Patient } from '../types';

interface AgendaProps {
  profile: Profile | null;
}

const LOCATIONS = ['Clínica', 'Domicílio', 'Escola', 'Remoto'];

const STATUS_CFG: Record<AppointmentStatus, { label: string; bg: string; color: string; border: string }> = {
  agendado: { label: 'Agendado', bg: 'var(--primary-light)', color: 'var(--primary)', border: '#C6DDD8' },
  concluido: { label: 'Concluído', bg: 'var(--green-light)', color: 'var(--green)', border: '#C0E0CE' },
  cancelado: { label: 'Cancelado', bg: '#F3F3F3', color: 'var(--muted)', border: 'var(--border)' },
  falta: { label: 'Falta', bg: 'var(--red-light)', color: 'var(--red)', border: '#F0CCCC' },
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 12px',
  border: '1px solid var(--border)',
  borderRadius: 5,
  fontSize: 13.5,
  color: 'var(--fg)',
  background: 'var(--bg)',
  outline: 'none',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--fg-2)',
  marginBottom: 6,
  letterSpacing: '0.02em',
};

type ViewMode = 'dia' | 'semana' | 'mes' | 'agenda';

const VIEW_LABELS: Record<ViewMode, string> = { dia: 'Dia', semana: 'Semana', mes: 'Mês', agenda: 'Agenda' };
const WEEKDAY_ABBR = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const AGENDA_WINDOW_DAYS = 30;

function addDaysToDateInput(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return dateInputOf(d);
}

function addMonthsToDateInput(dateStr: string, months: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setMonth(d.getMonth() + months);
  return dateInputOf(d);
}

function startOfWeek(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() - d.getDay());
  return dateInputOf(d);
}

function startOfMonth(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(1);
  return dateInputOf(d);
}

/** Primeiro dia (domingo) da grade de semanas que cobre o mês de `dateStr`
 * — inclui dias do mês anterior para completar a primeira semana. */
function startOfMonthGrid(dateStr: string): string {
  return startOfWeek(startOfMonth(dateStr));
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatDayLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const str = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function formatWeekRangeLabel(weekStart: string): string {
  const start = new Date(`${weekStart}T00:00:00`);
  const end = new Date(`${addDaysToDateInput(weekStart, 6)}T00:00:00`);
  const sameMonth = start.getMonth() === end.getMonth();
  const startStr = `${start.getDate()}${sameMonth ? '' : ` ${MONTHS_ABBR[start.getMonth()]}`}`;
  const endStr = `${end.getDate()} ${MONTHS_ABBR[end.getMonth()]}`;
  return `${startStr} – ${endStr} de ${end.getFullYear()}`;
}

const MONTHS_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function formatMonthLabel(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  const str = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(d);
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function isSameDay(a: string, b: string): boolean {
  return a === b;
}

interface AppointmentModalProps {
  clinicId: string;
  patients: Patient[];
  aplicadores: AplicadorOption[];
  editing: AppointmentSummary | null;
  defaultDate: string;
  organizerId: string;
  onClose: () => void;
  onSaved: () => void;
}

function AppointmentModal({ clinicId, patients, aplicadores, editing, defaultDate, organizerId, onClose, onSaved }: AppointmentModalProps) {
  const [patientId, setPatientId] = useState(editing?.patientId ?? patients[0]?.id ?? '');
  const [professionalId, setProfessionalId] = useState(editing?.professionalId ?? aplicadores[0]?.id ?? '');
  const [date, setDate] = useState(editing ? dateInputOf(new Date(editing.scheduledAt)) : defaultDate);
  const [time, setTime] = useState(editing ? new Date(editing.scheduledAt).toTimeString().slice(0, 5) : '09:00');
  const [duration, setDuration] = useState(String(editing?.durationMinutes ?? 60));
  const [location, setLocation] = useState(editing?.location ?? LOCATIONS[0]);
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId || !professionalId || !date || !time) {
      setError('Preencha paciente, profissional, data e horário.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const scheduledAt = new Date(`${date}T${time}`).toISOString();
      if (editing) {
        await updateAppointment(editing.id, {
          scheduledAt,
          durationMinutes: Number(duration),
          location,
          notes,
        });
      } else {
        await createAppointment(
          { clinicId, patientId, professionalId, scheduledAt, durationMinutes: Number(duration), location, notes },
          organizerId,
        );
      }
      onSaved();
    } catch {
      setError('Não foi possível salvar o agendamento. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      style={{
        position: 'fixed', inset: 0, background: 'rgba(27, 26, 23, 0.4)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100,
      }}
    >
      <div
        className="modal-card"
        style={{
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8,
          padding: '28px', maxWidth: 460, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>
            {editing ? 'Reagendar atendimento' : 'Novo agendamento'}
          </span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="agenda-paciente" style={labelStyle}>Paciente</label>
              {editing ? (
                <div style={{ ...inputStyle, background: 'var(--surface)', color: 'var(--fg-2)' }}>
                  {editing.patientName}
                </div>
              ) : (
                <select id="agenda-paciente" value={patientId} onChange={e => setPatientId(e.target.value)} style={{ ...inputStyle, appearance: 'none' }}>
                  {patients.length === 0 && <option value="">Nenhum paciente</option>}
                  {patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
            </div>
            <div>
              <label htmlFor="agenda-profissional" style={labelStyle}>Profissional</label>
              {editing ? (
                <div style={{ ...inputStyle, background: 'var(--surface)', color: 'var(--fg-2)' }}>
                  {editing.professionalName}
                </div>
              ) : (
                <select id="agenda-profissional" value={professionalId} onChange={e => setProfessionalId(e.target.value)} style={{ ...inputStyle, appearance: 'none' }}>
                  {aplicadores.length === 0 && <option value="">Nenhum profissional</option>}
                  {aplicadores.map(t => <option key={t.id} value={t.id}>{t.fullName}</option>)}
                </select>
              )}
            </div>
          </div>

          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="agenda-data" style={labelStyle}>Data</label>
              <input id="agenda-data" type="date" value={date} onChange={e => setDate(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="agenda-horario" style={labelStyle}>Horário</label>
              <input id="agenda-horario" type="time" value={time} onChange={e => setTime(e.target.value)} style={inputStyle} />
            </div>
          </div>

          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="agenda-duracao-minutos" style={labelStyle}>Duração (minutos)</label>
              <select id="agenda-duracao-minutos" value={duration} onChange={e => setDuration(e.target.value)} style={{ ...inputStyle, appearance: 'none' }}>
                {['30', '45', '60', '90', '120'].map(d => <option key={d} value={d}>{d} min</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="agenda-local" style={labelStyle}>Local</label>
              <select id="agenda-local" value={location} onChange={e => setLocation(e.target.value)} style={{ ...inputStyle, appearance: 'none' }}>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="agenda-observacoes" style={labelStyle}>Observações</label>
            <textarea
              id="agenda-observacoes"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={3}
              placeholder="Detalhes do agendamento…"
              style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
            />
          </div>

          {error && (
            <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
            <button
              type="button"
              onClick={onClose}
              style={{ padding: '8px 16px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13.5, color: 'var(--fg-2)', cursor: 'pointer' }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{
                padding: '8px 18px', background: 'var(--primary)', color: 'white',
                border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500,
                cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface AppointmentRowProps {
  appt: AppointmentSummary;
  canOrganize: boolean;
  showBorder: boolean;
  onStatusChange: (appt: AppointmentSummary, status: AppointmentSummary['status']) => void;
  onEdit: (appt: AppointmentSummary) => void;
}

/** Linha completa de um agendamento — usada pelas views Dia e Agenda
 * (Semana/Mês usam AppointmentChip, compacto demais para os botões de status). */
function AppointmentRow({ appt, canOrganize, showBorder, onStatusChange, onEdit }: AppointmentRowProps) {
  const cfg = STATUS_CFG[appt.status];
  return (
    <div
      className="row-wrap"
      style={{
        display: 'flex', alignItems: 'center', gap: 16, padding: '14px 18px',
        borderBottom: showBorder ? '1px solid var(--border-light)' : 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', width: 68, flexShrink: 0 }}>
        <ClockIcon size={12} />
        {formatTime(appt.scheduledAt)}
      </div>
      <div className="row-main" style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>{appt.patientName}</div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
          {appt.professionalName} · {appt.durationMinutes} min · {appt.location}
        </div>
      </div>
      <span
        style={{
          fontSize: 11, fontWeight: 500, color: cfg.color, background: cfg.bg,
          border: `1px solid ${cfg.border}`, padding: '2px 8px', borderRadius: 3, flexShrink: 0,
        }}
      >
        {cfg.label}
      </span>
      {canOrganize && (
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {appt.status === 'agendado' && (
            <>
              <button
                onClick={() => onStatusChange(appt, 'concluido')}
                style={{ padding: '4px 9px', background: 'none', border: '1px solid var(--border)', borderRadius: 4, fontSize: 11.5, color: 'var(--green)', cursor: 'pointer' }}
              >
                Concluído
              </button>
              <button
                onClick={() => onStatusChange(appt, 'falta')}
                style={{ padding: '4px 9px', background: 'none', border: '1px solid var(--border)', borderRadius: 4, fontSize: 11.5, color: 'var(--red)', cursor: 'pointer' }}
              >
                Falta
              </button>
              <button
                onClick={() => onStatusChange(appt, 'cancelado')}
                style={{ padding: '4px 9px', background: 'none', border: '1px solid var(--border)', borderRadius: 4, fontSize: 11.5, color: 'var(--muted)', cursor: 'pointer' }}
              >
                Cancelar
              </button>
            </>
          )}
          <button
            onClick={() => onEdit(appt)}
            aria-label="Reagendar"
            style={{ padding: '4px 8px', background: 'none', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--muted)', cursor: 'pointer', display: 'flex' }}
          >
            <EditIcon size={12} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Chip compacto de um agendamento — usado nas views Semana e Mês, onde não
 * há espaço para a linha completa (com botões de status). Clicar abre o
 * modal de edição (se puder organizar) sem disparar o clique do dia/célula
 * por trás (stopPropagation). */
function AppointmentChip({ appt, onClick }: { appt: AppointmentSummary; onClick: () => void }) {
  const cfg = STATUS_CFG[appt.status];
  return (
    <button
      onClick={e => { e.stopPropagation(); onClick(); }}
      title={`${formatTime(appt.scheduledAt)} · ${appt.patientName} · ${cfg.label}`}
      style={{
        display: 'block', width: '100%', textAlign: 'left', padding: '2px 5px', marginBottom: 3,
        background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 3,
        fontSize: 10.5, color: cfg.color, cursor: 'pointer',
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}
    >
      {formatTime(appt.scheduledAt)} {appt.patientName}
    </button>
  );
}

function appointmentsForDay(appointments: AppointmentSummary[], day: string): AppointmentSummary[] {
  return appointments
    .filter(a => dateInputOf(new Date(a.scheduledAt)) === day)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
}

export default function Agenda({ profile }: AgendaProps) {
  const canOrganize = profile?.role === 'admin' || profile?.role === 'supervisor';
  const today = dateInputOf(new Date());

  const [viewMode, setViewMode] = useState<ViewMode>('dia');
  const [date, setDate] = useState(today);
  const [appointments, setAppointments] = useState<AppointmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [patients, setPatients] = useState<Patient[]>([]);
  const [aplicadores, setAplicadores] = useState<AplicadorOption[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<AppointmentSummary | null>(null);

  // Intervalo buscado depende só da view atual — todas as 4 views mostram
  // a mesma lista de agendamentos, só reorganizada (nenhuma faz uma
  // consulta "diferente", só um intervalo de datas diferente).
  const rangeFrom =
    viewMode === 'dia' ? date
    : viewMode === 'semana' ? startOfWeek(date)
    : viewMode === 'mes' ? startOfMonthGrid(date)
    : date;
  const rangeTo =
    viewMode === 'dia' ? addDaysToDateInput(date, 1)
    : viewMode === 'semana' ? addDaysToDateInput(startOfWeek(date), 7)
    : viewMode === 'mes' ? addDaysToDateInput(startOfMonthGrid(date), 42)
    : addDaysToDateInput(date, AGENDA_WINDOW_DAYS);

  const loadAppointments = () => {
    setLoading(true);
    setLoadError('');
    // Meia-noite LOCAL — "T00:00:00" sem fuso seria lida como UTC pelo banco
    // e agendamentos depois das 21h (Brasília) cairiam no dia errado.
    listAppointments({ from: startOfLocalDayIso(rangeFrom), to: startOfLocalDayIso(rangeTo) })
      .then(setAppointments)
      .catch(() => setLoadError('Não foi possível carregar a agenda.'))
      .finally(() => setLoading(false));
  };

  useEffect(loadAppointments, [rangeFrom, rangeTo]);

  useEffect(() => {
    if (!canOrganize) return;
    listPatients().then(setPatients).catch(() => setPatients([]));
    listAplicadores().then(setAplicadores).catch(() => setAplicadores([]));
  }, [canOrganize]);

  const handleStatusChange = async (appt: AppointmentSummary, status: AppointmentSummary['status']) => {
    try {
      await updateAppointmentStatus(appt.id, status);
      if (profile) {
        logEvent(profile.id, profile.clinicId, `Marcou agendamento como "${STATUS_CFG[status].label}"`, 'appointment', appt.id, { patientId: appt.patientId });
      }
      loadAppointments();
    } catch {
      setLoadError('Não foi possível atualizar o status. Tente novamente.');
    }
  };

  const openEdit = (appt: AppointmentSummary) => {
    if (!canOrganize) return;
    setEditing(appt);
    setShowModal(true);
  };

  const jumpToDay = (day: string) => {
    setDate(day);
    setViewMode('dia');
  };

  const goPrev = () => {
    if (viewMode === 'dia') setDate(d => addDaysToDateInput(d, -1));
    else if (viewMode === 'semana') setDate(d => addDaysToDateInput(d, -7));
    else if (viewMode === 'mes') setDate(d => addMonthsToDateInput(d, -1));
    else setDate(d => addDaysToDateInput(d, -AGENDA_WINDOW_DAYS));
  };

  const goNext = () => {
    if (viewMode === 'dia') setDate(d => addDaysToDateInput(d, 1));
    else if (viewMode === 'semana') setDate(d => addDaysToDateInput(d, 7));
    else if (viewMode === 'mes') setDate(d => addMonthsToDateInput(d, 1));
    else setDate(d => addDaysToDateInput(d, AGENDA_WINDOW_DAYS));
  };

  const headerLabel =
    viewMode === 'dia' ? formatDayLabel(date)
    : viewMode === 'semana' ? formatWeekRangeLabel(startOfWeek(date))
    : viewMode === 'mes' ? formatMonthLabel(date)
    : `A partir de ${formatDayLabel(date)}`;

  const countLabel =
    viewMode === 'dia' ? 'neste dia'
    : viewMode === 'semana' ? 'nesta semana'
    : viewMode === 'mes' ? 'neste mês'
    : `nos próximos ${AGENDA_WINDOW_DAYS} dias`;

  const weekDays = viewMode === 'semana' ? Array.from({ length: 7 }, (_, i) => addDaysToDateInput(startOfWeek(date), i)) : [];
  const monthDays = viewMode === 'mes' ? Array.from({ length: 42 }, (_, i) => addDaysToDateInput(startOfMonthGrid(date), i)) : [];
  const currentMonth = new Date(`${date}T00:00:00`).getMonth();

  const agendaDays = viewMode === 'agenda'
    ? Array.from({ length: AGENDA_WINDOW_DAYS }, (_, i) => addDaysToDateInput(date, i))
        .map(day => ({ day, items: appointmentsForDay(appointments, day) }))
        .filter(group => group.items.length > 0)
    : [];

  return (
    <div style={{ maxWidth: viewMode === 'mes' || viewMode === 'semana' ? 1100 : 900, margin: '0 auto', padding: '36px 32px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 500, fontFamily: "'Lora', serif", color: 'var(--fg)', margin: 0 }}>
            Agenda
          </h1>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 3 }}>
            {appointments.length} atendimento{appointments.length !== 1 ? 's' : ''} {countLabel}
          </div>
        </div>
        {canOrganize && (
          <button
            onClick={() => { setEditing(null); setShowModal(true); }}
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px',
              background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 13, fontWeight: 500, cursor: 'pointer',
            }}
          >
            <PlusIcon size={13} />
            Novo agendamento
          </button>
        )}
      </div>

      {/* View switcher */}
      <div style={{ display: 'inline-flex', gap: 2, padding: 3, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 6, marginBottom: 16 }}>
        {(Object.keys(VIEW_LABELS) as ViewMode[]).map(mode => (
          <button
            key={mode}
            onClick={() => setViewMode(mode)}
            style={{
              padding: '6px 14px', borderRadius: 4, border: 'none', cursor: 'pointer',
              fontSize: 12.5, fontWeight: 500,
              background: viewMode === mode ? 'var(--surface)' : 'transparent',
              color: viewMode === mode ? 'var(--primary)' : 'var(--muted)',
              boxShadow: viewMode === mode ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
            }}
          >
            {VIEW_LABELS[mode]}
          </button>
        ))}
      </div>

      {/* Date navigator */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <button
          onClick={goPrev}
          aria-label="Anterior"
          style={{ padding: '6px 8px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 5, cursor: 'pointer', color: 'var(--fg-2)', display: 'flex' }}
        >
          <ArrowLeftIcon size={14} />
        </button>
        {viewMode === 'dia' ? (
          <input
            type="date"
            aria-label="Data"
            value={date}
            onChange={e => setDate(e.target.value)}
            style={{ padding: '7px 10px', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13, color: 'var(--fg)', background: 'var(--surface)', outline: 'none' }}
          />
        ) : null}
        <button
          onClick={goNext}
          aria-label="Próximo"
          style={{ padding: '6px 8px', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 5, cursor: 'pointer', color: 'var(--fg-2)', display: 'flex' }}
        >
          <ChevronRightIcon size={14} />
        </button>
        <button
          onClick={() => setDate(today)}
          style={{ padding: '7px 12px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 12.5, color: 'var(--muted)', cursor: 'pointer' }}
        >
          Hoje
        </button>
        <div style={{ fontSize: 13.5, color: 'var(--fg-2)', fontWeight: 500 }}>{headerLabel}</div>
      </div>

      {loading ? (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
          Carregando…
        </div>
      ) : loadError ? (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '48px 16px', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
          {loadError}
        </div>
      ) : viewMode === 'dia' ? (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
          {(() => {
            const dayAppointments = appointmentsForDay(appointments, date);
            return dayAppointments.length === 0 ? (
              <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                Nenhum atendimento agendado para este dia.
              </div>
            ) : (
              dayAppointments.map((appt, i) => (
                <AppointmentRow
                  key={appt.id}
                  appt={appt}
                  canOrganize={canOrganize}
                  showBorder={i < dayAppointments.length - 1}
                  onStatusChange={handleStatusChange}
                  onEdit={openEdit}
                />
              ))
            );
          })()}
        </div>
      ) : viewMode === 'semana' ? (
        // Grade de 7 colunas não empilha em tela estreita (deixaria de ser uma
        // semana) — rola na horizontal em vez disso, mesma técnica das
        // tabelas (ver .table-scroll em src/index.css).
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Semana">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 10, minWidth: 770 }}>
          {weekDays.map(day => {
            const items = appointmentsForDay(appointments, day);
            const isToday = isSameDay(day, today);
            const d = new Date(`${day}T00:00:00`);
            return (
              <div
                key={day}
                onClick={() => jumpToDay(day)}
                style={{
                  background: 'var(--surface)', border: `1px solid ${isToday ? 'var(--primary)' : 'var(--border)'}`,
                  borderRadius: 7, padding: 8, minHeight: 160, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6,
                }}
              >
                <div style={{ textAlign: 'center', marginBottom: 2 }}>
                  <div style={{ fontSize: 10.5, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{WEEKDAY_ABBR[d.getDay()]}</div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: isToday ? 'var(--primary)' : 'var(--fg)' }}>{d.getDate()}</div>
                </div>
                {items.length === 0 ? (
                  <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'center', marginTop: 8 }}>—</div>
                ) : (
                  items.map(appt => <AppointmentChip key={appt.id} appt={appt} onClick={() => openEdit(appt)} />)
                )}
              </div>
            );
          })}
        </div>
        </div>
      ) : viewMode === 'mes' ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Mês">
        <div style={{ minWidth: 770 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 6 }}>
            {WEEKDAY_ABBR.map(w => (
              <div key={w} style={{ textAlign: 'center', fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{w}</div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gridAutoRows: '1fr', gap: 4 }}>
            {monthDays.map(day => {
              const items = appointmentsForDay(appointments, day);
              const isToday = isSameDay(day, today);
              const d = new Date(`${day}T00:00:00`);
              const inCurrentMonth = d.getMonth() === currentMonth;
              const visible = items.slice(0, 3);
              const extra = items.length - visible.length;
              return (
                <div
                  key={day}
                  onClick={() => jumpToDay(day)}
                  style={{
                    background: 'var(--surface)', border: `1px solid ${isToday ? 'var(--primary)' : 'var(--border)'}`,
                    borderRadius: 6, padding: 6, minHeight: 92, cursor: 'pointer', opacity: inCurrentMonth ? 1 : 0.45,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: isToday ? 700 : 500, color: isToday ? 'var(--primary)' : 'var(--fg-2)', marginBottom: 4 }}>
                    {d.getDate()}
                  </div>
                  {visible.map(appt => <AppointmentChip key={appt.id} appt={appt} onClick={() => openEdit(appt)} />)}
                  {extra > 0 && (
                    <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>+{extra} mais</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        </div>
      ) : (
        // agenda (lista cronológica)
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {agendaDays.length === 0 ? (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
              Nenhum atendimento agendado no período.
            </div>
          ) : (
            agendaDays.map(group => (
              <div key={group.day}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--fg-2)', marginBottom: 6, paddingLeft: 2 }}>
                  {isSameDay(group.day, today) ? 'Hoje — ' : ''}{formatDayLabel(group.day)}
                </div>
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
                  {group.items.map((appt, i) => (
                    <AppointmentRow
                      key={appt.id}
                      appt={appt}
                      canOrganize={canOrganize}
                      showBorder={i < group.items.length - 1}
                      onStatusChange={handleStatusChange}
                      onEdit={openEdit}
                    />
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {showModal && canOrganize && profile && (
        <AppointmentModal
          clinicId={profile.clinicId}
          patients={patients}
          aplicadores={aplicadores}
          editing={editing}
          defaultDate={date}
          organizerId={profile.id}
          onClose={() => setShowModal(false)}
          onSaved={() => {
            if (profile) {
              logEvent(
                profile.id,
                profile.clinicId,
                editing ? 'Reagendou atendimento' : 'Agendou atendimento',
                'appointment',
                editing?.id ?? null,
                editing ? { patientId: editing.patientId } : {},
              );
            }
            setShowModal(false);
            loadAppointments();
          }}
        />
      )}
    </div>
  );
}
