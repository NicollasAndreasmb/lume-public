/**
 * Arquivo: Objectives.tsx
 *
 * Objetivo:
 * Lista de objetivos terapêuticos de todos os pacientes visíveis ao
 * usuário, com filtro por paciente/status e cadastro de novo objetivo.
 *
 * Responsabilidades:
 * - listar objetivos (RLS já restringe o(a) aplicador(a) aos próprios pacientes);
 * - cadastrar objetivo, criando um plano de intervenção "ativo" para o
 *   paciente quando ainda não existir um. O campo "Programa" sugere, via
 *   <datalist>, os programas já usados nesse paciente (listProgramNamesForPatient),
 *   mas continua texto livre — permite criar um programa novo a qualquer momento;
 * - atalhos por linha: ativar/desativar, editar (modal detalhado) e excluir.
 *
 * Principais exportações:
 * - Objectives (tela)
 * - NewObjectiveModal (reusado em NewSession.tsx quando o paciente não tem
 *   objetivo ativo e na aba Objetivos do paciente)
 * - EditObjectiveModal e ObjectiveActions (reusados na aba Objetivos de
 *   PatientProfile.tsx)
 *
 * Links:
 * - ver src/services/objectives.ts (listAllObjectives/listProgramNamesForPatient/createObjectiveForPatient/updateObjective)
 * - ver src/services/audit.ts (logEvent no cadastro/edição/exclusão)
 * - ver src/views/PatientProfile.tsx (aba "Objetivos" do paciente, mesmos dados filtrados)
 */

import { useEffect, useState } from 'react';
import type { Patient, Profile } from '../types';
import { listPatients } from '../services/patients';
import {
  createObjectiveForPatients,
  deleteObjective,
  listAllObjectives,
  listProgramNamesForPatient,
  updateObjective,
  type NewObjectiveInput,
  type ObjectiveWithPatient,
} from '../services/objectives';
import { logEvent } from '../services/audit';
import { showToast } from '../components/Toaster';
import { CheckIcon, EditIcon, PlusIcon, XIcon, TrashIcon } from '../components/Icons';

interface ObjectivesProps {
  profile: Profile | null;
}

const STATUS_CFG = {
  'em-andamento': { label: 'Em andamento', bg: 'var(--teal-light)', color: 'var(--teal)', border: '#B8DADA' },
  adquirido: { label: 'Adquirido', bg: 'var(--green-light)', color: 'var(--green)', border: '#B8D8C8' },
  introduzido: { label: 'Introduzido', bg: 'var(--amber-light)', color: 'var(--amber)', border: '#F0DCAA' },
  'em-espera': { label: 'Em espera', bg: '#F3F3F5', color: 'var(--muted)', border: 'var(--border)' },
};

const STATUS_ORDER = ['em-espera', 'introduzido', 'em-andamento', 'adquirido'] as const;

// "Ativo" = qualquer status diferente de "em espera" — mesma regra de
// listActiveObjectivesForPatient(), que decide o que aparece no registro de
// atendimento. Ao ativar, o objetivo vai para "introduzido" (primeiro status
// ativo da sequência). A VALIDAR com a clínica: status de destino ao ativar.
const ACTIVATED_STATUS: ObjectiveWithPatient['status'] = 'introduzido';

function Sparkline({ scores }: { scores: number[] }) {
  const w = 48, h = 20;
  const max = 100;

  if (scores.length === 0) {
    return <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>—</span>;
  }

  if (scores.length === 1) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
          <circle cx={w / 2} cy={h - (scores[0] / max) * h} r="2.5" fill="var(--primary)" />
        </svg>
        <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>→</span>
      </div>
    );
  }

  const pts = scores.map((s, i) => ({
    x: (i / (scores.length - 1)) * w,
    y: h - (s / max) * h,
  }));
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const trend = last.y < prev.y ? 1 : last.y > prev.y ? -1 : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <path d={d} fill="none" stroke="var(--primary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={last.x} cy={last.y} r="2.5" fill="var(--primary)" />
      </svg>
      <span style={{ fontSize: 11.5, color: trend > 0 ? 'var(--green)' : trend < 0 ? 'var(--red)' : 'var(--muted)' }}>
        {trend > 0 ? '↑' : trend < 0 ? '↓' : '→'}
      </span>
    </div>
  );
}

function MiniBar({ value, target }: { value: number; target: number }) {
  const pct = Math.min((value / target) * 100, 100);
  const color = value >= target ? 'var(--green)' : value >= target * 0.7 ? 'var(--primary)' : 'var(--amber)';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 2 }} />
      </div>
      <span style={{ fontSize: 12, color: 'var(--muted)', minWidth: 32, textAlign: 'right' }}>
        {value}%
      </span>
    </div>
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

interface NewObjectiveModalProps {
  patients: Patient[];
  initialStatus?: NewObjectiveInput['status'];
  onClose: () => void;
  onCreated: (objectives: ObjectiveWithPatient[]) => void;
}

export function NewObjectiveModal({ patients, initialStatus = 'em-espera', onClose, onCreated }: NewObjectiveModalProps) {
  const [patientIds, setPatientIds] = useState<string[]>(patients[0] ? [patients[0].id] : []);
  const [name, setName] = useState('');
  const [programName, setProgramName] = useState('');
  const [usedProgramNames, setUsedProgramNames] = useState<string[]>([]);
  const [status, setStatus] = useState<NewObjectiveInput['status']>(initialStatus);
  const [targetValue, setTargetValue] = useState('80');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const togglePatient = (id: string) => {
    setPatientIds(prev => (prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]));
  };

  useEffect(() => {
    // Sugestão de "programas já trabalhados" some quando mais de um
    // paciente está selecionado — os programas usados diferem entre eles,
    // então sugerir os de um só induziria ao erro.
    if (patientIds.length !== 1) {
      setUsedProgramNames([]);
      return;
    }
    listProgramNamesForPatient(patientIds[0])
      .then(setUsedProgramNames)
      .catch(() => setUsedProgramNames([]));
  }, [patientIds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (patientIds.length === 0 || !name || !programName) {
      setError('Selecione ao menos um paciente e preencha objetivo e programa.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const created = await createObjectiveForPatients({
        patientIds,
        name,
        programName,
        status,
        targetValue: Number(targetValue) || 80,
      });
      onCreated(
        created.map(objective => ({
          ...objective,
          patientName: patients.find(p => p.id === objective.patientId)?.name ?? '—',
        })),
      );
    } catch {
      setError('Não foi possível cadastrar o objetivo. Tente novamente.');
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
          padding: '28px', maxWidth: 440, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Novo objetivo</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div id="objectives-pacientes-label" style={labelStyle}>
              Pacientes {patientIds.length > 1 && <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({patientIds.length} selecionados — cria uma cópia independente para cada um)</span>}
            </div>
            {patients.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Nenhum paciente ativo.</div>
            ) : (
              <div role="group" aria-labelledby="objectives-pacientes-label" style={{ border: '1px solid var(--border)', borderRadius: 5, maxHeight: 160, overflowY: 'auto' }}>
                {patients.map(p => (
                  <label
                    key={p.id}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', fontSize: 13, color: 'var(--fg)', cursor: 'pointer', borderBottom: '1px solid var(--border-light)' }}
                  >
                    <input type="checkbox" checked={patientIds.includes(p.id)} onChange={() => togglePatient(p.id)} />
                    {p.name}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div>
            <label htmlFor="objectives-objetivo" style={labelStyle}>Objetivo</label>
            <input id="objectives-objetivo" type="text" value={name} onChange={e => setName(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label htmlFor="objectives-programa" style={labelStyle}>Programa</label>
            <input
              id="objectives-programa"
              type="text"
              list="programas-ja-trabalhados"
              value={programName}
              onChange={e => setProgramName(e.target.value)}
              placeholder="Selecione um já usado ou digite um novo"
              style={inputStyle}
            />
            <datalist id="programas-ja-trabalhados">
              {usedProgramNames.map(p => <option key={p} value={p} />)}
            </datalist>
          </div>
          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="objectives-status" style={labelStyle}>Status</label>
              <select
                id="objectives-status"
                value={status}
                onChange={e => setStatus(e.target.value as NewObjectiveInput['status'])}
                style={{ ...inputStyle, appearance: 'none' }}
              >
                {STATUS_ORDER.map(s => (
                  <option key={s} value={s}>{STATUS_CFG[s].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="objectives-meta" style={labelStyle}>Meta (%)</label>
              <input
                id="objectives-meta"
                type="number"
                min={1}
                max={100}
                value={targetValue}
                onChange={e => setTargetValue(e.target.value)}
                style={inputStyle}
              />
            </div>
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

interface EditObjectiveModalProps {
  objective: ObjectiveWithPatient;
  onClose: () => void;
  onSaved: (objective: ObjectiveWithPatient) => void;
}

export function EditObjectiveModal({ objective, onClose, onSaved }: EditObjectiveModalProps) {
  const [name, setName] = useState(objective.name);
  const [programName, setProgramName] = useState(objective.program);
  const [usedProgramNames, setUsedProgramNames] = useState<string[]>([]);
  const [status, setStatus] = useState(objective.status);
  const [targetValue, setTargetValue] = useState(String(objective.target));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    listProgramNamesForPatient(objective.patientId)
      .then(setUsedProgramNames)
      .catch(() => setUsedProgramNames([]));
  }, [objective.patientId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(targetValue);
    if (!name.trim() || !programName.trim()) {
      setError('Preencha objetivo e programa.');
      return;
    }
    if (!Number.isInteger(target) || target < 1 || target > 100) {
      setError('A meta deve ser um número inteiro entre 1 e 100.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await updateObjective(objective.id, { name, programName, status, targetValue: target });
      onSaved({ ...objective, name: name.trim(), program: programName.trim(), status, target });
    } catch {
      setError('Não foi possível salvar as alterações. Tente novamente.');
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
        role="dialog"
        aria-labelledby="edit-objective-title"
        style={{
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8,
          padding: '28px', maxWidth: 440, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span id="edit-objective-title" style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Editar objetivo</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 18 }}>
          Paciente: {objective.patientName}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label htmlFor="edit-objective-name" style={labelStyle}>Objetivo</label>
            <input id="edit-objective-name" type="text" value={name} onChange={e => setName(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label htmlFor="edit-objective-program" style={labelStyle}>Programa</label>
            <input
              id="edit-objective-program"
              type="text"
              list="edit-programas-ja-trabalhados"
              value={programName}
              onChange={e => setProgramName(e.target.value)}
              style={inputStyle}
            />
            <datalist id="edit-programas-ja-trabalhados">
              {usedProgramNames.map(p => <option key={p} value={p} />)}
            </datalist>
          </div>
          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="edit-objective-status" style={labelStyle}>Status</label>
              <select
                id="edit-objective-status"
                value={status}
                onChange={e => setStatus(e.target.value as ObjectiveWithPatient['status'])}
                style={{ ...inputStyle, appearance: 'none' }}
              >
                {STATUS_ORDER.map(s => (
                  <option key={s} value={s}>{STATUS_CFG[s].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-objective-target" style={labelStyle}>Meta (%)</label>
              <input
                id="edit-objective-target"
                type="number"
                min={1}
                max={100}
                value={targetValue}
                onChange={e => setTargetValue(e.target.value)}
                style={inputStyle}
              />
            </div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            Objetivos "Em espera" não aparecem no registro de atendimento.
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
              {saving ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const rowActionStyle: React.CSSProperties = {
  padding: 5, background: 'none', border: '1px solid var(--border)', borderRadius: 4,
  display: 'flex', alignItems: 'center', justifyContent: 'center',
};

interface ObjectiveActionsProps {
  objective: ObjectiveWithPatient;
  profile: Profile | null;
  onStatusChanged: (status: ObjectiveWithPatient['status']) => void;
  onDeleted: () => void;
  onEdit: () => void;
}

/**
 * Atalhos por objetivo — Ativar/Desativar, Editar e Excluir. Usado na tela
 * Objetivos e na aba Objetivos do perfil do paciente (PatientProfile.tsx),
 * para os dois lugares terem exatamente o mesmo comportamento, auditoria e
 * avisos. A edição em si (modal) fica com quem chama, via onEdit.
 */
export function ObjectiveActions({ objective, profile, onStatusChanged, onDeleted, onEdit }: ObjectiveActionsProps) {
  const [busy, setBusy] = useState(false);
  const isWaiting = objective.status === 'em-espera';

  const handleToggleActive = async () => {
    const nextStatus = isWaiting ? ACTIVATED_STATUS : 'em-espera';
    setBusy(true);
    try {
      await updateObjective(objective.id, { status: nextStatus });
      onStatusChanged(nextStatus);
      showToast(isWaiting ? `"${objective.name}" ativado — já aparece no registro de atendimento.` : `"${objective.name}" desativado (em espera).`);
      if (profile) {
        logEvent(profile.id, profile.clinicId, isWaiting ? 'Ativou objetivo' : 'Desativou objetivo', 'objective', objective.id, { patientId: objective.patientId, name: objective.name, from: objective.status, to: nextStatus });
      }
    } catch {
      showToast('Não foi possível alterar o status do objetivo. Tente novamente.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Excluir o objetivo "${objective.name}" de ${objective.patientName}? Os registros de desempenho associados também serão removidos.`)) {
      return;
    }
    setBusy(true);
    try {
      await deleteObjective(objective.id);
      onDeleted();
      showToast(`Objetivo "${objective.name}" excluído.`);
      if (profile) logEvent(profile.id, profile.clinicId, 'Excluiu objetivo', 'objective', objective.id, { patientId: objective.patientId, name: objective.name });
    } catch {
      showToast('Não foi possível excluir o objetivo. Tente novamente.', 'error');
      setBusy(false);
    }
  };

  const disabledStyle = { cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.5 : 1 };

  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <button
        onClick={handleToggleActive}
        disabled={busy}
        aria-label={`${isWaiting ? 'Ativar' : 'Desativar'} objetivo ${objective.name}`}
        title={isWaiting ? 'Ativar: passa para "Introduzido" e aparece no registro de atendimento' : 'Desativar: volta para "Em espera" e sai do registro de atendimento'}
        style={{
          ...rowActionStyle, ...disabledStyle, padding: '4px 8px', minWidth: 74, minHeight: 28, fontSize: 12, fontWeight: 500,
          color: isWaiting ? 'var(--primary)' : 'var(--fg-2)',
        }}
      >
        {isWaiting ? 'Ativar' : 'Desativar'}
      </button>
      <button
        onClick={onEdit}
        disabled={busy}
        aria-label={`Editar objetivo ${objective.name}`}
        title="Editar objetivo"
        style={{ ...rowActionStyle, ...disabledStyle, minWidth: 28, minHeight: 28, color: 'var(--fg-2)' }}
      >
        <EditIcon size={12} />
      </button>
      <button
        onClick={handleDelete}
        disabled={busy}
        aria-label={`Excluir objetivo ${objective.name}`}
        title="Excluir objetivo"
        style={{ ...rowActionStyle, ...disabledStyle, minWidth: 28, minHeight: 28, color: 'var(--red)' }}
      >
        <TrashIcon size={12} />
      </button>
    </div>
  );
}

export default function Objectives({ profile }: ObjectivesProps) {
  const [objectives, setObjectives] = useState<ObjectiveWithPatient[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedPatient, setSelectedPatient] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [showNewObjective, setShowNewObjective] = useState(false);
  const [editing, setEditing] = useState<ObjectiveWithPatient | null>(null);

  useEffect(() => {
    listAllObjectives()
      .then(setObjectives)
      .catch(() => setLoadError('Não foi possível carregar os objetivos.'))
      .finally(() => setLoading(false));
    listPatients()
      .then(list => setPatients(list.filter(p => p.status === 'ativo')))
      .catch(() => setPatients([]));
  }, []);

  const filtered = objectives.filter(o => {
    const matchP = selectedPatient === 'all' || o.patientId === selectedPatient;
    const matchS = selectedStatus === 'all' || o.status === selectedStatus;
    return matchP && matchS;
  });

  const counts = {
    'em-andamento': filtered.filter(o => o.status === 'em-andamento').length,
    adquirido: filtered.filter(o => o.status === 'adquirido').length,
    introduzido: filtered.filter(o => o.status === 'introduzido').length,
    'em-espera': filtered.filter(o => o.status === 'em-espera').length,
  };

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '36px 32px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 500, fontFamily: "'Lora', serif", color: 'var(--fg)', margin: 0 }}>
            Objetivos
          </h1>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 3 }}>
            {objectives.length} objetivos · {objectives.filter(o => o.status === 'em-andamento').length} em andamento
          </div>
        </div>
        <button
          onClick={() => setShowNewObjective(true)}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px',
            background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 13, fontWeight: 500, cursor: 'pointer',
          }}
        >
          <PlusIcon size={13} />
          Novo objetivo
        </button>
      </div>

      {/* Summary tiles */}
      <div className="grid-responsive-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
        {(Object.entries(STATUS_CFG) as [keyof typeof STATUS_CFG, typeof STATUS_CFG[keyof typeof STATUS_CFG]][]).map(([key, cfg]) => (
          <button
            key={key}
            onClick={() => setSelectedStatus(selectedStatus === key ? 'all' : key)}
            style={{
              padding: '12px 14px',
              background: selectedStatus === key ? cfg.bg : 'var(--surface)',
              border: `1px solid ${selectedStatus === key ? cfg.border : 'var(--border)'}`,
              borderRadius: 6,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'all 0.1s',
            }}
          >
            <div style={{ fontSize: 20, fontWeight: 600, color: cfg.color, marginBottom: 2 }}>
              {counts[key]}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{cfg.label}</div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, alignItems: 'center' }}>
        <select
          aria-label="Filtrar por paciente"
          value={selectedPatient}
          onChange={e => setSelectedPatient(e.target.value)}
          style={{
            padding: '7px 10px', border: '1px solid var(--border)', borderRadius: 5,
            fontSize: 13, color: 'var(--fg)', background: 'var(--surface)', outline: 'none',
          }}
        >
          <option value="all">Todos os pacientes</option>
          {patients.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        {selectedStatus !== 'all' && (
          <button
            onClick={() => setSelectedStatus('all')}
            style={{
              padding: '6px 10px', background: 'none', border: '1px solid var(--border)',
              borderRadius: 4, fontSize: 12.5, color: 'var(--muted)', cursor: 'pointer',
            }}
          >
            ✕ Limpar filtro
          </button>
        )}
      </div>

      {/* Table — min-width fixo (não max-content) em cabeçalho e linhas para
          que as colunas "fr" fiquem com a mesma largura em todas; abaixo
          disso o container rola na horizontal em vez de espremer o texto.
          No celular (≤ 640 px) cada linha vira um cartão (.objectives-table
          em src/index.css), com as ações sempre à vista. */}
      <div className="table-scroll objectives-table" tabIndex={0} role="region" aria-label="Lista de objetivos" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflowX: 'auto', overflowY: 'hidden' }}>
        {/* Header */}
        <div className="obj-head" style={{
          display: 'grid', gridTemplateColumns: '2fr 116px 1fr 136px 72px 136px', minWidth: 820,
          padding: '8px 16px', borderBottom: '1px solid var(--border)', background: 'var(--bg)',
          gap: 12,
        }}>
          {['Objetivo', 'Status', 'Paciente', 'Progresso', 'Evolução', 'Ações'].map((h, i) => (
            <div key={i} style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              {h}
            </div>
          ))}
        </div>

        {loading ? (
          <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
            Carregando objetivos…
          </div>
        ) : loadError ? (
          <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
            {loadError}
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
            Nenhum objetivo encontrado com estes filtros.
          </div>
        ) : (
          filtered.map((obj, i) => {
            const cfg = STATUS_CFG[obj.status];
            const last = obj.recentScores[obj.recentScores.length - 1];
            return (
              <div
                key={obj.id}
                className="obj-row"
                style={{
                  display: 'grid', gridTemplateColumns: '2fr 116px 1fr 136px 72px 136px', minWidth: 820,
                  padding: '12px 16px', gap: 12,
                  borderBottom: i < filtered.length - 1 ? '1px solid var(--border-light)' : 'none',
                  alignItems: 'center',
                  transition: 'background 0.1s',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <div className="obj-name">
                  <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', marginBottom: 1 }}>{obj.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{obj.program}</div>
                </div>
                <div className="obj-status">
                  <span style={{
                    display: 'inline-block', padding: '2px 7px', borderRadius: 3,
                    fontSize: 11, fontWeight: 500, background: cfg.bg, color: cfg.color,
                    border: `1px solid ${cfg.border}`,
                  }}>
                    {cfg.label}
                  </span>
                </div>
                <div className="obj-patient" style={{ fontSize: 13, color: 'var(--fg-2)' }}>{obj.patientName}</div>
                <div className="obj-progress">
                  {obj.status === 'adquirido' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--green)', fontSize: 12.5 }}>
                      <CheckIcon size={12} /> Meta atingida
                    </div>
                  ) : obj.status === 'em-espera' ? (
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>Não iniciado</span>
                  ) : last === undefined ? (
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>Sem registros</span>
                  ) : (
                    <MiniBar value={last} target={obj.target} />
                  )}
                </div>
                <div className="obj-evolution">
                  {obj.status !== 'em-espera' && <Sparkline scores={obj.recentScores} />}
                </div>
                <div className="obj-actions">
                  <ObjectiveActions
                    objective={obj}
                    profile={profile}
                    onStatusChanged={status => setObjectives(prev => prev.map(o => (o.id === obj.id ? { ...o, status } : o)))}
                    onDeleted={() => setObjectives(prev => prev.filter(o => o.id !== obj.id))}
                    onEdit={() => setEditing(obj)}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {showNewObjective && (
        <NewObjectiveModal
          patients={patients}
          onClose={() => setShowNewObjective(false)}
          onCreated={created => {
            setObjectives(prev => [...prev, ...created]);
            showToast(created.length === 1 ? 'Objetivo cadastrado.' : `Objetivo cadastrado para ${created.length} pacientes.`);
            if (profile) {
              for (const objective of created) {
                logEvent(profile.id, profile.clinicId, 'Cadastrou objetivo', 'objective', objective.id, { patientId: objective.patientId, name: objective.name });
              }
            }
            setShowNewObjective(false);
          }}
        />
      )}

      {editing && (
        <EditObjectiveModal
          objective={editing}
          onClose={() => setEditing(null)}
          onSaved={updated => {
            setObjectives(prev => prev.map(o => (o.id === updated.id ? updated : o)));
            showToast('Alterações do objetivo salvas.');
            if (profile) {
              logEvent(profile.id, profile.clinicId, 'Editou objetivo', 'objective', updated.id, { patientId: updated.patientId, name: updated.name });
            }
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
