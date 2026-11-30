/**
 * Arquivo: Patients.tsx
 *
 * Objetivo:
 * Lista de pacientes, pré-cadastro/triagem de paciente novo e cadastro
 * completo.
 *
 * Responsabilidades:
 * - listar pacientes com busca/filtro por status (dados já escopados por
 *   RLS: aplicador(a) só vê os próprios);
 * - filtro "Pré-cadastros" (só admin/supervisor): triagem inicial leve
 *   (nome, responsável, contato, motivo) antes do cadastro completo — ver
 *   supabase/migrations/20260912100000_create_patient_preregistrations.sql
 *   sobre por que isso é uma tabela própria, não um status de patients;
 * - cada pré-cadastro gera automaticamente um checklist fixo de 4 tarefas
 *   de admissão (atribuíveis a um responsável, com prazo — ver
 *   PreregistrationTasksModal), nunca tarefas livres;
 * - "Converter" reabre o formulário de cadastro completo (NewPatientModal)
 *   pré-preenchido com nome/responsável do pré-cadastro;
 * - cadastrar paciente, restrito a admin/supervisor (canCreatePatient),
 *   incluindo perfil do aluno/anamnese opcionais (texto livre) trazidos de
 *   uma avaliação prévia;
 * - depois de cadastrar, oferecer anexar documentos (laudos/avaliações já
 *   existentes) antes de fechar o modal — precisa do paciente já existir
 *   por causa do caminho no bucket (ver AttachmentsPanel).
 *
 * Links:
 * - ver src/services/patients.ts (listPatients/createPatient/listAplicadores)
 * - ver src/services/preregistrations.ts (pré-cadastro e checklist)
 * - ver src/components/AttachmentsPanel.tsx (anexos no fim do cadastro)
 * - ver src/services/audit.ts (logEvent no cadastro/pré-cadastro)
 * - ver src/views/PatientProfile.tsx (tela de destino ao clicar num paciente,
 *   onde perfil/anamnese/documentos continuam editáveis depois)
 */

import { useEffect, useState } from 'react';
import type { Patient, Profile } from '../types';
import { createPatient, listPatients, listAplicadores, type AplicadorOption } from '../services/patients';
import { listUsers } from '../services/users';
import {
  listPreregistrations,
  createPreregistration,
  discardPreregistration,
  markConverted,
  listTasksForPreregistration,
  updateTask,
  TASK_LABELS,
  type Preregistration,
  type PreregistrationTask,
} from '../services/preregistrations';
import { logEvent } from '../services/audit';
import { dateInputOf, formatFullDate } from '../lib/format';
import { avatarColorFor } from '../lib/avatarColor';
import AttachmentsPanel from '../components/AttachmentsPanel';
import { SearchIcon, PlusIcon, ChevronRightIcon, XIcon, CheckIcon, ClipboardIcon } from '../components/Icons';

interface PatientsProps {
  onSelectPatient: (p: Patient) => void;
  profile: Profile | null;
}

function StatusBadge({ status }: { status: Patient['status'] }) {
  const cfg = {
    ativo: { label: 'Ativo', bg: 'var(--green-light)', color: 'var(--green)', border: '#C0E0CE' },
    pausado: { label: 'Pausado', bg: 'var(--amber-light)', color: 'var(--amber)', border: '#F0DCBC' },
    inativo: { label: 'Inativo', bg: '#F3F3F3', color: 'var(--muted)', border: 'var(--border)' },
  }[status];

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        borderRadius: 3,
        fontSize: 11.5,
        fontWeight: 500,
        background: cfg.bg,
        color: cfg.color,
        border: `1px solid ${cfg.border}`,
        letterSpacing: '0.01em',
      }}
    >
      {cfg.label}
    </span>
  );
}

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

interface NewPatientModalProps {
  aplicadores: AplicadorOption[];
  profile: Profile | null;
  initialFullName?: string;
  initialGuardianName?: string;
  onClose: () => void;
  onCreated: (p: Patient) => void;
}

function NewPatientModal({ aplicadores, profile, initialFullName, initialGuardianName, onClose, onCreated }: NewPatientModalProps) {
  const [fullName, setFullName] = useState(initialFullName ?? '');
  const [birthDate, setBirthDate] = useState('');
  const [abaLevel, setAbaLevel] = useState('');
  const [guardianName, setGuardianName] = useState(initialGuardianName ?? '');
  const [primaryAplicadorId, setPrimaryAplicadorId] = useState(aplicadores[0]?.id ?? '');
  const [profileNotes, setProfileNotes] = useState('');
  const [anamnesis, setAnamnesis] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [createdPatient, setCreatedPatient] = useState<Patient | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !birthDate || !guardianName || !primaryAplicadorId) {
      setError('Preencha nome, data de nascimento, responsável e aplicador(a).');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const patient = await createPatient({
        clinicId: profile?.clinicId ?? '',
        fullName,
        birthDate,
        abaLevel,
        guardianName,
        primaryAplicadorId,
        startDate: dateInputOf(new Date()),
        profileNotes,
        anamnesis,
      });
      // Não chama onCreated ainda — primeiro oferece anexar documentos
      // (precisa do paciente já existir, por causa do caminho no bucket).
      setCreatedPatient(patient);
    } catch {
      setError('Não foi possível cadastrar o paciente. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  if (createdPatient) {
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
            padding: '28px', maxWidth: 480, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ color: 'var(--green)' }}><CheckIcon size={16} /></span>
            <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>{createdPatient.name} cadastrado(a)</span>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 18 }}>
            Se já tiver laudos ou relatórios de avaliação prévia, pode anexar agora ou depois, pelo perfil do paciente.
          </div>
          <AttachmentsPanel clinicId={profile?.clinicId ?? ''} patientId={createdPatient.id} uploadedBy={profile?.id ?? ''} canManage={!!profile} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
            <button
              data-modal-close
              onClick={() => onCreated(createdPatient)}
              style={{
                padding: '8px 18px', background: 'var(--primary)', color: 'white',
                border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500, cursor: 'pointer',
              }}
            >
              Concluir
            </button>
          </div>
        </div>
      </div>
    );
  }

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
          padding: '28px', maxWidth: 440, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Novo paciente</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label htmlFor="patients-nome-completo" style={labelStyle}>Nome completo</label>
            <input id="patients-nome-completo" type="text" value={fullName} onChange={e => setFullName(e.target.value)} style={inputStyle} />
          </div>
          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="patients-data-de-nascimento" style={labelStyle}>Data de nascimento</label>
              <input id="patients-data-de-nascimento" type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="patients-nivel-observacao" style={labelStyle}>Nível / observação</label>
              <input
                id="patients-nivel-observacao"
                type="text"
                value={abaLevel}
                onChange={e => setAbaLevel(e.target.value)}
                placeholder="ex.: TEA Nível 2"
                style={inputStyle}
              />
            </div>
          </div>
          <div>
            <label htmlFor="patients-responsavel" style={labelStyle}>Responsável</label>
            <input id="patients-responsavel" type="text" value={guardianName} onChange={e => setGuardianName(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label htmlFor="patients-aplicador-a-responsavel" style={labelStyle}>Aplicador(a) responsável</label>
            <select
              id="patients-aplicador-a-responsavel"
              value={primaryAplicadorId}
              onChange={e => setPrimaryAplicadorId(e.target.value)}
              style={{ ...inputStyle, appearance: 'none' }}
            >
              {aplicadores.length === 0 && <option value="">Nenhum aplicador(a) cadastrado</option>}
              {aplicadores.map(t => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="patients-perfil-do-aluno-opcional" style={labelStyle}>Perfil do aluno (opcional)</label>
            <textarea
              id="patients-perfil-do-aluno-opcional"
              value={profileNotes}
              onChange={e => setProfileNotes(e.target.value)}
              placeholder="Rotinas, preferências, comunicação, interesses — o que já se sabe da avaliação prévia…"
              rows={3}
              style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
            />
          </div>
          <div>
            <label htmlFor="patients-anamnese-opcional" style={labelStyle}>Anamnese (opcional)</label>
            <textarea
              id="patients-anamnese-opcional"
              value={anamnesis}
              onChange={e => setAnamnesis(e.target.value)}
              placeholder="Histórico relevante trazido pela família…"
              rows={3}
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
              {saving ? 'Salvando…' : 'Cadastrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface NewPreregistrationModalProps {
  onClose: () => void;
  onCreated: () => void;
  clinicId: string;
  createdBy: string;
}

function NewPreregistrationModal({ onClose, onCreated, clinicId, createdBy }: NewPreregistrationModalProps) {
  const [fullName, setFullName] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianContact, setGuardianContact] = useState('');
  const [referralReason, setReferralReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !guardianName) {
      setError('Preencha nome e responsável.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await createPreregistration({ clinicId, fullName, guardianName, guardianContact, referralReason }, createdBy);
      onCreated();
    } catch {
      setError('Não foi possível registrar o pré-cadastro. Tente novamente.');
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
          padding: '28px', maxWidth: 420, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Novo pré-cadastro</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 16 }}>
          Registro rápido de um primeiro contato — o cadastro completo (data de nascimento, aplicador(a)) acontece depois, na conversão.
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label htmlFor="patients-nome-completo-2" style={labelStyle}>Nome completo</label>
            <input id="patients-nome-completo-2" type="text" value={fullName} onChange={e => setFullName(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label htmlFor="patients-responsavel-2" style={labelStyle}>Responsável</label>
            <input id="patients-responsavel-2" type="text" value={guardianName} onChange={e => setGuardianName(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label htmlFor="patients-contato-do-responsavel" style={labelStyle}>Contato do responsável</label>
            <input id="patients-contato-do-responsavel" type="text" value={guardianContact} onChange={e => setGuardianContact(e.target.value)} placeholder="Telefone ou e-mail" style={inputStyle} />
          </div>
          <div>
            <label htmlFor="patients-motivo-do-contato" style={labelStyle}>Motivo do contato</label>
            <textarea
              id="patients-motivo-do-contato"
              value={referralReason}
              onChange={e => setReferralReason(e.target.value)}
              placeholder="Como chegou até a clínica, o que está buscando…"
              rows={3}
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
              {saving ? 'Salvando…' : 'Registrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface PreregistrationTasksModalProps {
  preregistration: Preregistration;
  onClose: () => void;
  onChanged: () => void;
}

function PreregistrationTasksModal({ preregistration, onClose, onChanged }: PreregistrationTasksModalProps) {
  const [tasks, setTasks] = useState<PreregistrationTask[]>([]);
  const [staff, setStaff] = useState<{ id: string; fullName: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([listTasksForPreregistration(preregistration.id), listUsers()])
      .then(([t, users]) => {
        setTasks(t);
        setStaff(users.map(u => ({ id: u.id, fullName: u.fullName })));
      })
      .catch(() => setError('Não foi possível carregar as tarefas.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, [preregistration.id]);

  const handleToggle = async (task: PreregistrationTask) => {
    setBusyTaskId(task.id);
    try {
      await updateTask(task.id, { status: task.status === 'concluido' ? 'pendente' : 'concluido' });
      load();
      onChanged();
    } catch {
      setError('Não foi possível atualizar a tarefa.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleAssign = async (task: PreregistrationTask, assignedTo: string) => {
    try {
      await updateTask(task.id, { assignedTo: assignedTo || null });
      load();
    } catch {
      setError('Não foi possível atribuir a tarefa.');
    }
  };

  const handleDueDate = async (task: PreregistrationTask, dueDate: string) => {
    try {
      await updateTask(task.id, { dueDate: dueDate || null });
      load();
    } catch {
      setError('Não foi possível definir o prazo.');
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
          padding: '28px', maxWidth: 520, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>
            Checklist de admissão — {preregistration.fullName}
          </span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        {error && (
          <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px', marginBottom: 14 }}>
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>Carregando…</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowX: 'auto' }}>
            {tasks.map(task => (
              <div
                key={task.id}
                style={{
                  display: 'grid', gridTemplateColumns: '20px 1fr 150px 130px', minWidth: 440, gap: 10, alignItems: 'center',
                  padding: '10px 12px', background: 'var(--bg)', border: '1px solid var(--border-light)', borderRadius: 6,
                }}
              >
                <input
                  type="checkbox"
                  checked={task.status === 'concluido'}
                  disabled={busyTaskId === task.id}
                  onChange={() => handleToggle(task)}
                  style={{ width: 16, height: 16, cursor: 'pointer' }}
                />
                <span
                  style={{
                    fontSize: 13, color: task.status === 'concluido' ? 'var(--muted)' : 'var(--fg)',
                    textDecoration: task.status === 'concluido' ? 'line-through' : 'none',
                  }}
                >
                  {TASK_LABELS[task.taskType]}
                </span>
                <select
                  value={task.assignedTo ?? ''}
                  onChange={e => handleAssign(task, e.target.value)}
                  style={{ ...inputStyle, padding: '5px 8px', fontSize: 12, appearance: 'none' }}
                >
                  <option value="">Sem responsável</option>
                  {staff.map(s => <option key={s.id} value={s.id}>{s.fullName}</option>)}
                </select>
                <input
                  type="date"
                  value={task.dueDate ?? ''}
                  onChange={e => handleDueDate(task, e.target.value)}
                  style={{ ...inputStyle, padding: '5px 8px', fontSize: 12 }}
                />
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
          <button
            onClick={onClose}
            style={{ padding: '8px 18px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500, cursor: 'pointer' }}
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

type Filter = 'todos' | 'ativo' | 'pausado' | 'pre-cadastro';

export default function Patients({ onSelectPatient, profile }: PatientsProps) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [aplicadores, setAplicadores] = useState<AplicadorOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('todos');
  const [showNewPatient, setShowNewPatient] = useState(false);

  const [preregistrations, setPreregistrations] = useState<Preregistration[]>([]);
  const [loadingPreregistrations, setLoadingPreregistrations] = useState(true);
  const [preregError, setPreregError] = useState('');
  const [showNewPreregistration, setShowNewPreregistration] = useState(false);
  const [taskModalFor, setTaskModalFor] = useState<Preregistration | null>(null);
  const [convertingFrom, setConvertingFrom] = useState<Preregistration | null>(null);

  const canCreatePatient = profile?.role === 'admin' || profile?.role === 'supervisor';

  const loadPreregistrations = () => {
    setLoadingPreregistrations(true);
    setPreregError('');
    listPreregistrations()
      .then(setPreregistrations)
      .catch(() => setPreregError('Não foi possível carregar os pré-cadastros.'))
      .finally(() => setLoadingPreregistrations(false));
  };

  useEffect(() => {
    listPatients()
      .then(setPatients)
      .catch(() => setLoadError('Não foi possível carregar os pacientes.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (filter === 'pre-cadastro' && canCreatePatient) loadPreregistrations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  useEffect(() => {
    if (showNewPatient || convertingFrom) {
      listAplicadores().then(setAplicadores).catch(() => setAplicadores([]));
    }
  }, [showNewPatient, convertingFrom]);

  const filtered = patients.filter(p => {
    const matchQ =
      !query ||
      p.name.toLowerCase().includes(query.toLowerCase()) ||
      p.aplicador.toLowerCase().includes(query.toLowerCase());
    const matchF = filter === 'todos' || filter === 'pre-cadastro' || p.status === filter;
    return matchQ && matchF;
  });

  const activePreregistrations = preregistrations.filter(p => p.status === 'em-triagem');

  const filterBtn = (id: Filter, label: string) => (
    <button
      key={id}
      onClick={() => setFilter(id)}
      style={{
        padding: '5px 12px',
        background: filter === id ? 'var(--primary)' : 'transparent',
        color: filter === id ? 'white' : 'var(--muted)',
        border: `1px solid ${filter === id ? 'var(--primary)' : 'var(--border)'}`,
        borderRadius: 4,
        fontSize: 12.5,
        fontWeight: filter === id ? 500 : 400,
        cursor: 'pointer',
        transition: 'all 0.1s',
      }}
    >
      {label}
    </button>
  );

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '36px 32px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 28,
        }}
      >
        <div>
          <h1
            style={{
              fontSize: 20,
              fontWeight: 500,
              fontFamily: "'Lora', serif",
              color: 'var(--fg)',
              margin: 0,
            }}
          >
            Pacientes
          </h1>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 3 }}>
            {patients.filter(p => p.status === 'ativo').length} ativos ·{' '}
            {patients.length} no total
            {canCreatePatient && activePreregistrations.length > 0 && (
              <> · {activePreregistrations.length} em triagem</>
            )}
          </div>
        </div>
        {canCreatePatient && (
          <button
            onClick={() => filter === 'pre-cadastro' ? setShowNewPreregistration(true) : setShowNewPatient(true)}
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
            {filter === 'pre-cadastro' ? 'Novo pré-cadastro' : 'Novo paciente'}
          </button>
        )}
      </div>

      {/* Search + filters */}
      <div
        style={{
          display: 'flex',
          gap: 12,
          alignItems: 'center',
          marginBottom: 20,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', flex: 1, maxWidth: 320 }}>
          <div
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--muted)',
              pointerEvents: 'none',
            }}
          >
            <SearchIcon size={14} />
          </div>
          <input
            type="text"
            placeholder="Buscar por nome ou aplicador(a)…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 10px 8px 32px',
              border: '1px solid var(--border)',
              borderRadius: 5,
              fontSize: 13.5,
              color: 'var(--fg)',
              background: 'var(--surface)',
              outline: 'none',
            }}
            onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
            onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
          />
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {filterBtn('todos', 'Todos')}
          {filterBtn('ativo', 'Ativos')}
          {filterBtn('pausado', 'Pausados')}
          {canCreatePatient && filterBtn('pre-cadastro', 'Pré-cadastros')}
        </div>
      </div>

      {/* Table */}
      {filter === 'pre-cadastro' ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Pré-cadastros" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflowX: 'auto', overflowY: 'hidden' }}>
          <div
            style={{
              display: 'grid', gridTemplateColumns: '1.6fr 1.4fr 1.6fr 90px 110px 140px', minWidth: 900,
              padding: '8px 16px', borderBottom: '1px solid var(--border)', background: 'var(--bg)',
            }}
          >
            {['Paciente', 'Responsável', 'Motivo', 'Checklist', 'Status', ''].map((h, i) => (
              <div key={i} style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                {h}
              </div>
            ))}
          </div>

          {loadingPreregistrations ? (
            <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>Carregando…</div>
          ) : preregError ? (
            <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>{preregError}</div>
          ) : preregistrations.length === 0 ? (
            <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>
              Nenhum pré-cadastro registrado ainda.
            </div>
          ) : (
            preregistrations.map((p, i) => {
              const statusCfg = {
                'em-triagem': { label: 'Em triagem', bg: 'var(--primary-light)', color: 'var(--primary)', border: '#C6DDD8' },
                convertido: { label: 'Convertido', bg: 'var(--green-light)', color: 'var(--green)', border: '#C0E0CE' },
                descartado: { label: 'Descartado', bg: '#F3F3F3', color: 'var(--muted)', border: 'var(--border)' },
              }[p.status];
              return (
                <div
                  key={p.id}
                  style={{
                    display: 'grid', gridTemplateColumns: '1.6fr 1.4fr 1.6fr 90px 110px 140px', minWidth: 900,
                    padding: '13px 16px', gap: 8, alignItems: 'center',
                    borderBottom: i < preregistrations.length - 1 ? '1px solid var(--border-light)' : 'none',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)' }}>{p.fullName}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>{formatFullDate(p.createdAt)}</div>
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--fg-2)' }}>
                    {p.guardianName}
                    {p.guardianContact && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.guardianContact}</div>}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.referralReason || '—'}
                  </div>
                  <button
                    onClick={() => setTaskModalFor(p)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 5, padding: '4px 8px',
                      background: 'none', border: '1px solid var(--border)', borderRadius: 4,
                      fontSize: 12, color: 'var(--fg-2)', cursor: 'pointer',
                    }}
                  >
                    <ClipboardIcon size={12} />
                    {p.totalTasksCount - p.pendingTasksCount}/{p.totalTasksCount}
                  </button>
                  <span style={{ fontSize: 11, fontWeight: 500, color: statusCfg.color, background: statusCfg.bg, border: `1px solid ${statusCfg.border}`, padding: '2px 8px', borderRadius: 3, justifySelf: 'start' }}>
                    {statusCfg.label}
                  </span>
                  {p.status === 'em-triagem' ? (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        onClick={() => setConvertingFrom(p)}
                        style={{ padding: '4px 9px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 4, fontSize: 11.5, cursor: 'pointer' }}
                      >
                        Converter
                      </button>
                      <button
                        onClick={async () => {
                          if (!window.confirm(`Descartar o pré-cadastro de "${p.fullName}"?`)) return;
                          await discardPreregistration(p.id);
                          loadPreregistrations();
                        }}
                        style={{ padding: '4px 9px', background: 'none', border: '1px solid var(--border)', borderRadius: 4, fontSize: 11.5, color: 'var(--muted)', cursor: 'pointer' }}
                      >
                        Descartar
                      </button>
                    </div>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>—</span>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
      <div
        className="table-scroll patients-table"
        tabIndex={0}
        role="region"
        aria-label="Lista de pacientes"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: 7,
          overflowX: 'auto',
          overflowY: 'hidden',
        }}
      >
        {/* Header row */}
        <div
          className="pt-head"
          style={{
            display: 'grid',
            gridTemplateColumns: '2fr 60px 1.2fr 90px 100px 32px',
            minWidth: 740,
            padding: '8px 16px',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg)',
          }}
        >
          {['Nome', 'Idade', 'Acompanhamento', 'Status', 'Último atend.', ''].map((h, i) => (
            <div
              key={i}
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--muted)',
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
              }}
            >
              {h}
            </div>
          ))}
        </div>

        {/* Rows */}
        {loading ? (
          <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
            Carregando pacientes…
          </div>
        ) : loadError ? (
          <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
            {loadError}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '48px 16px', textAlign: 'center' }}>
            <div style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 6 }}>
              {patients.length === 0 ? 'Nenhum paciente cadastrado ainda.' : `Nenhum paciente encontrado para "${query}"`}
            </div>
            {patients.length > 0 && (
              <div style={{ color: 'var(--muted)', fontSize: 12.5 }}>
                Verifique a grafia ou limpe o filtro de busca.
              </div>
            )}
          </div>
        ) : (
          filtered.map((p, i) => (
            <div
              key={p.id}
              onClick={() => onSelectPatient(p)}
              role="button"
              tabIndex={0}
              className="pt-row"
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectPatient(p);
                }
              }}
              style={{
                display: 'grid',
                gridTemplateColumns: '2fr 60px 1.2fr 90px 100px 32px',
                minWidth: 740,
                padding: '13px 16px',
                borderBottom: i < filtered.length - 1 ? '1px solid var(--border-light)' : 'none',
                alignItems: 'center',
                cursor: 'pointer',
                transition: 'background 0.1s',
              }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
            >
              {/* Name */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    background: `${avatarColorFor(p.id)}1F`,
                    color: avatarColorFor(p.id),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 10,
                    fontWeight: 600,
                    flexShrink: 0,
                  }}
                >
                  {p.initials}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)' }}>
                    {p.name}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.level}</div>
                </div>
              </div>

              {/* Age */}
              <div className="pt-age" style={{ fontSize: 13.5, color: 'var(--fg-2)' }}>{p.age} a</div>

              {/* Aplicador(a) */}
              <div className="pt-aplicador" style={{ fontSize: 13, color: 'var(--fg-2)' }}>{p.aplicador}</div>

              {/* Status */}
              <div className="pt-status">
                <StatusBadge status={p.status} />
              </div>

              {/* Last session */}
              <div className="pt-last" style={{ fontSize: 13, color: 'var(--muted)' }}>{p.lastSession}</div>

              {/* Arrow */}
              <div className="pt-arrow" style={{ color: 'var(--muted)' }}>
                <ChevronRightIcon size={14} />
              </div>
            </div>
          ))
        )}
      </div>
      )}

      {filter !== 'pre-cadastro' && filtered.length > 0 && (
        <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted)', textAlign: 'right' }}>
          {filtered.length} {filtered.length === 1 ? 'paciente' : 'pacientes'}
        </div>
      )}

      {showNewPatient && (
        <NewPatientModal
          aplicadores={aplicadores}
          profile={profile}
          onClose={() => setShowNewPatient(false)}
          onCreated={patient => {
            setPatients(prev => [...prev, patient].sort((a, b) => a.name.localeCompare(b.name)));
            if (profile) logEvent(profile.id, profile.clinicId, 'Cadastrou paciente', 'patient', patient.id, { name: patient.name });
            setShowNewPatient(false);
          }}
        />
      )}

      {showNewPreregistration && profile && (
        <NewPreregistrationModal
          clinicId={profile.clinicId}
          createdBy={profile.id}
          onClose={() => setShowNewPreregistration(false)}
          onCreated={() => {
            logEvent(profile.id, profile.clinicId, 'Registrou pré-cadastro', 'patient_preregistration', null, {});
            setShowNewPreregistration(false);
            loadPreregistrations();
          }}
        />
      )}

      {taskModalFor && (
        <PreregistrationTasksModal
          preregistration={taskModalFor}
          onClose={() => { setTaskModalFor(null); loadPreregistrations(); }}
          onChanged={loadPreregistrations}
        />
      )}

      {convertingFrom && (
        <NewPatientModal
          aplicadores={aplicadores}
          profile={profile}
          initialFullName={convertingFrom.fullName}
          initialGuardianName={convertingFrom.guardianName}
          onClose={() => setConvertingFrom(null)}
          onCreated={async patient => {
            setPatients(prev => [...prev, patient].sort((a, b) => a.name.localeCompare(b.name)));
            await markConverted(convertingFrom.id, patient.id);
            if (profile) {
              logEvent(profile.id, profile.clinicId, 'Cadastrou paciente', 'patient', patient.id, { name: patient.name });
              logEvent(profile.id, profile.clinicId, 'Converteu pré-cadastro', 'patient_preregistration', convertingFrom.id, { patientId: patient.id });
            }
            setConvertingFrom(null);
            loadPreregistrations();
          }}
        />
      )}
    </div>
  );
}
