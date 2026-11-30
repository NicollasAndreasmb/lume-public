/**
 * Arquivo: PatientProfile.tsx
 *
 * Objetivo:
 * Perfil de um paciente — resumo, atendimentos, objetivos, atividades,
 * perfil do aluno/anamnese, avaliações, relatórios salvos e documentos
 * anexados, todos reais; edição de cadastro.
 *
 * Responsabilidades:
 * - carregar objetivos, atendimentos, atividades, avaliações, relatórios
 *   salvos e perfil/anamnese do paciente;
 * - editar perfil do aluno/anamnese (texto livre, sem estrutura fixa — ver
 *   migration 20260911190000) e o cadastro do paciente (reatribuição de
 *   aplicador(a) restrita a admin/supervisor, mesma regra do RLS de patients);
 * - anexar/baixar/remover documentos (aba "Documentos", ver AttachmentsPanel);
 * - mostrar sugestões sobre os objetivos (aba "Objetivos", ver
 *   objectiveSuggestions.ts) e sobre atividades faltando para objetivos em
 *   andamento/adquiridos (aba "Atividades", ver activitySuggestions.ts) —
 *   sempre dispensáveis, regras determinísticas sobre dados já registrados,
 *   nunca uma decisão automática; a aba "Atividades" também mostra o texto
 *   de Perfil do aluno/Anamnese ao lado da sugestão, para o profissional
 *   ler ao decidir o conteúdo da atividade, sem nenhuma interpretação
 *   automática desse texto;
 * - cadastrar/remover atividades (NewActivityModal: manual ou a partir de
 *   um PDF importado, aba "Atividades") e avaliações formais
 *   (NewAssessmentModal, aba "Avaliações").
 *
 * Nota: a aba "Relatórios" aqui é só consulta (lista o que já foi salvo em
 * src/views/Reports.tsx, a tela que efetivamente gera/salva um relatório) —
 * sem isso, um relatório salvo ficava irrecuperável pela UI depois de
 * gerado, o que contraria a proposta de centralização do produto.
 *
 * Links:
 * - ver src/services/objectives.ts, src/services/sessions.ts,
 *   src/services/activities.ts, src/services/assessments.ts,
 *   src/services/reports.ts e src/services/attachments.ts (dados das abas)
 * - ver src/services/patients.ts (getPatientEditData/updatePatient/
 *   getPatientProfileNotes/updatePatientProfileNotes)
 * - ver src/components/AttachmentsPanel.tsx (aba "Documentos")
 * - ver src/lib/objectiveSuggestions.ts (sugestões da aba "Objetivos")
 * - ver src/lib/activitySuggestions.ts (sugestões da aba "Atividades")
 * - ver src/services/audit.ts (logEvent na edição)
 */

import { useEffect, useState } from 'react';
import type { Activity, Objective, Patient, PatientAssessment, PatientStatus, Profile, SessionRecord } from '../types';
import { listObjectivesForPatient } from '../services/objectives';
import { listSessionsForPatient } from '../services/sessions';
import {
  createActivity,
  createActivityFromAttachment,
  deleteActivity,
  listActivitiesForPatient,
} from '../services/activities';
import {
  createAssessment,
  deleteAssessment,
  listAssessmentsForPatient,
  type CreateAssessmentInput,
} from '../services/assessments';
import { listReportsForPatient, type SavedReport } from '../services/reports';
import {
  getPatientEditData,
  getPatientProfileNotes,
  listAplicadores,
  updatePatient,
  updatePatientProfileNotes,
  type AplicadorOption,
} from '../services/patients';
import { getAttachmentDownloadUrl, uploadAttachment } from '../services/attachments';
import { logEvent } from '../services/audit';
import { showToast } from '../components/Toaster';
import { EditObjectiveModal, NewObjectiveModal, ObjectiveActions } from './Objectives';
import { formatFullDate } from '../lib/format';
import { avatarColorFor } from '../lib/avatarColor';
import AttachmentsPanel from '../components/AttachmentsPanel';
import { computeObjectiveSuggestions } from '../lib/objectiveSuggestions';
import { computeActivitySuggestions } from '../lib/activitySuggestions';
import {
  ArrowLeftIcon, PlusIcon, EditIcon, CheckIcon,
  FileTextIcon, XIcon, TargetIcon, ChevronRightIcon, ChevronDownIcon,
  DownloadIcon, TrashIcon, ClipboardIcon,
} from '../components/Icons';

interface PatientProfileProps {
  patient: Patient;
  profile: Profile | null;
  onBack: () => void;
  onNewSession: () => void;
  onPatientUpdated: (p: Patient) => void;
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

const PATIENT_STATUS_OPTIONS: { value: PatientStatus; label: string }[] = [
  { value: 'ativo', label: 'Ativo' },
  { value: 'pausado', label: 'Pausado' },
  { value: 'inativo', label: 'Inativo' },
];

interface EditPatientModalProps {
  patientId: string;
  canReassignAplicador: boolean;
  onClose: () => void;
  onSaved: (p: Patient) => void;
}

function EditPatientModal({ patientId, canReassignAplicador, onClose, onSaved }: EditPatientModalProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [abaLevel, setAbaLevel] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [status, setStatus] = useState<PatientStatus>('ativo');
  const [primaryAplicadorId, setPrimaryAplicadorId] = useState('');
  const [aplicadores, setAplicadores] = useState<AplicadorOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([getPatientEditData(patientId), listAplicadores()])
      .then(([data, aplicadorList]) => {
        setFullName(data.fullName);
        setBirthDate(data.birthDate);
        setAbaLevel(data.abaLevel);
        setGuardianName(data.guardianName);
        setStatus(data.status);
        setPrimaryAplicadorId(data.primaryAplicadorId);
        setAplicadores(aplicadorList);
      })
      .catch(() => setLoadError('Não foi possível carregar os dados do paciente.'))
      .finally(() => setLoading(false));
  }, [patientId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !birthDate || !guardianName || !primaryAplicadorId) {
      setError('Preencha nome, data de nascimento, responsável e aplicador(a).');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const updated = await updatePatient(patientId, {
        fullName,
        birthDate,
        abaLevel,
        guardianName,
        primaryAplicadorId,
        status,
      });
      onSaved(updated);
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
        style={{
          background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8,
          padding: '28px', maxWidth: 440, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Editar paciente</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        {loading ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
            Carregando…
          </div>
        ) : loadError ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
            {loadError}
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label htmlFor="patientprofile-nome-completo" style={labelStyle}>Nome completo</label>
              <input id="patientprofile-nome-completo" type="text" value={fullName} onChange={e => setFullName(e.target.value)} style={inputStyle} />
            </div>
            <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <label htmlFor="patientprofile-data-de-nascimento" style={labelStyle}>Data de nascimento</label>
                <input id="patientprofile-data-de-nascimento" type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} style={inputStyle} />
              </div>
              <div>
                <label htmlFor="patientprofile-nivel-observacao" style={labelStyle}>Nível / observação</label>
                <input id="patientprofile-nivel-observacao" type="text" value={abaLevel} onChange={e => setAbaLevel(e.target.value)} placeholder="ex.: TEA Nível 2" style={inputStyle} />
              </div>
            </div>
            <div>
              <label htmlFor="patientprofile-responsavel" style={labelStyle}>Responsável</label>
              <input id="patientprofile-responsavel" type="text" value={guardianName} onChange={e => setGuardianName(e.target.value)} style={inputStyle} />
            </div>
            <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <div>
                <label htmlFor="patientprofile-status" style={labelStyle}>Status</label>
                <select id="patientprofile-status" value={status} onChange={e => setStatus(e.target.value as PatientStatus)} style={{ ...inputStyle, appearance: 'none' }}>
                  {PATIENT_STATUS_OPTIONS.map(s => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="patientprofile-aplicador-a-responsavel" style={labelStyle}>Aplicador(a) responsável</label>
                {canReassignAplicador ? (
                  <select
                    id="patientprofile-aplicador-a-responsavel"
                    value={primaryAplicadorId}
                    onChange={e => setPrimaryAplicadorId(e.target.value)}
                    style={{ ...inputStyle, appearance: 'none' }}
                  >
                    {aplicadores.map(t => (
                      <option key={t.id} value={t.id}>{t.fullName}</option>
                    ))}
                  </select>
                ) : (
                  <div style={{ ...inputStyle, background: 'var(--surface)', color: 'var(--fg-2)' }}>
                    {aplicadores.find(t => t.id === primaryAplicadorId)?.fullName ?? '—'}
                  </div>
                )}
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
                {saving ? 'Salvando…' : 'Salvar alterações'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

const optionCardStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  padding: '16px',
  background: 'var(--bg)',
  border: '1px solid var(--border)',
  borderRadius: 8,
  cursor: 'pointer',
  textAlign: 'left',
  width: '100%',
  transition: 'border-color 0.1s, background 0.1s',
};

const optionIconStyle: React.CSSProperties = {
  width: 36,
  height: 36,
  borderRadius: '50%',
  background: 'var(--primary-light)',
  color: 'var(--primary)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
};

interface NewActivityModalProps {
  patientId: string;
  clinicId: string;
  uploadedBy: string;
  objectives: Objective[];
  initialObjectiveId?: string;
  onClose: () => void;
  onCreated: (activity: Activity) => void;
}

function NewActivityModal({
  patientId, clinicId, uploadedBy, objectives, initialObjectiveId, onClose, onCreated,
}: NewActivityModalProps) {
  const [mode, setMode] = useState<'escolha' | 'criar' | 'importar'>('escolha');
  const programSuggestions = [...new Set(objectives.map(o => o.program))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const initialObjective = objectives.find(o => o.id === initialObjectiveId);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [objectiveId, setObjectiveId] = useState(initialObjectiveId ?? '');
  const [programName, setProgramName] = useState(initialObjective?.program ?? '');
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');

  const [importName, setImportName] = useState('');
  const [importObjectiveId, setImportObjectiveId] = useState(initialObjectiveId ?? '');
  const [importProgramName, setImportProgramName] = useState(initialObjective?.program ?? '');
  const [category, setCategory] = useState('Atividade (PDF)');
  const [uploading, setUploading] = useState(false);
  const [importError, setImportError] = useState('');
  const [imported, setImported] = useState(false);

  const handleObjectiveChange = (id: string, setId: (v: string) => void, setProgram: (v: string) => void) => {
    setId(id);
    const obj = objectives.find(o => o.id === id);
    if (obj) setProgram(obj.program);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) {
      setCreateError('Preencha o nome da atividade.');
      return;
    }
    setCreateError('');
    setSaving(true);
    try {
      const created = await createActivity({
        clinicId,
        patientId,
        objectiveId: objectiveId || null,
        programName,
        name,
        description,
        createdBy: uploadedBy,
      });
      onCreated(created);
    } catch {
      setCreateError('Não foi possível cadastrar a atividade. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!importName) {
      setImportError('Preencha o nome da atividade antes de selecionar o arquivo.');
      return;
    }
    setImportError('');
    setUploading(true);
    try {
      const attachment = await uploadAttachment({
        clinicId, patientId, file, category: category.trim() || 'Atividade (PDF)', uploadedBy,
      });
      await createActivityFromAttachment({
        clinicId,
        patientId,
        objectiveId: importObjectiveId || null,
        programName: importProgramName,
        name: importName,
        attachmentId: attachment.id,
        createdBy: uploadedBy,
      });
      setImported(true);
    } catch {
      setImportError('Não foi possível enviar o documento. Tente novamente.');
    } finally {
      setUploading(false);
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>
            {mode === 'escolha' ? 'Nova atividade' : mode === 'criar' ? 'Criar atividade' : 'Importar documento'}
          </span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        {mode === 'escolha' && (
          <>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 18 }}>
              Como você quer registrar essa atividade?
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                onClick={() => setMode('criar')}
                style={optionCardStyle}
                onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border)')}
              >
                <div style={optionIconStyle}><TargetIcon size={17} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)' }}>Criar atividade</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    Cadastre um novo objetivo terapêutico direto no sistema.
                  </div>
                </div>
                <div style={{ color: 'var(--muted)', flexShrink: 0 }}><ChevronRightIcon size={14} /></div>
              </button>
              <button
                onClick={() => setMode('importar')}
                style={optionCardStyle}
                onMouseEnter={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                onMouseLeave={e => (e.currentTarget.style.borderColor = 'var(--border)')}
              >
                <div style={optionIconStyle}><FileTextIcon size={17} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)' }}>Importar documento (PDF)</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                    Anexe um PDF já pronto com a atividade — fica disponível na aba Documentos.
                  </div>
                </div>
                <div style={{ color: 'var(--muted)', flexShrink: 0 }}><ChevronRightIcon size={14} /></div>
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
              <button
                type="button"
                onClick={onClose}
                style={{ padding: '8px 16px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13.5, color: 'var(--fg-2)', cursor: 'pointer' }}
              >
                Cancelar
              </button>
            </div>
          </>
        )}

        {mode === 'criar' && (
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 12 }}>
            <div>
              <label htmlFor="patientprofile-atividade" style={labelStyle}>Atividade</label>
              <input id="patientprofile-atividade" type="text" value={name} onChange={e => setName(e.target.value)} placeholder="ex.: Nomear figuras geométricas" style={inputStyle} />
            </div>
            <div>
              <label htmlFor="patientprofile-descricao-instrucoes" style={labelStyle}>Descrição / instruções</label>
              <textarea
                id="patientprofile-descricao-instrucoes"
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Materiais, passo a passo, critério de sucesso…"
                rows={3}
                style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6, fontFamily: 'inherit' }}
              />
            </div>
            <div>
              <label htmlFor="patientprofile-objetivo-relacionado-opcional" style={labelStyle}>Objetivo relacionado (opcional)</label>
              <select
                id="patientprofile-objetivo-relacionado-opcional"
                value={objectiveId}
                onChange={e => handleObjectiveChange(e.target.value, setObjectiveId, setProgramName)}
                style={{ ...inputStyle, appearance: 'none' }}
              >
                <option value="">Nenhum — atividade livre</option>
                {objectives.map(o => (
                  <option key={o.id} value={o.id}>{o.name} — {o.program}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="patientprofile-programa" style={labelStyle}>Programa</label>
              <input
                id="patientprofile-programa"
                type="text"
                list="new-activity-programs"
                value={programName}
                onChange={e => setProgramName(e.target.value)}
                placeholder="Selecione um já usado ou digite um novo"
                style={inputStyle}
              />
              <datalist id="new-activity-programs">
                {programSuggestions.map(p => <option key={p} value={p} />)}
              </datalist>
            </div>

            {createError && (
              <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
                {createError}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', marginTop: 6 }}>
              <button
                type="button"
                onClick={() => setMode('escolha')}
                style={{ padding: '8px 12px', background: 'none', border: 'none', fontSize: 13, color: 'var(--muted)', cursor: 'pointer' }}
              >
                ← Voltar
              </button>
              <div style={{ display: 'flex', gap: 10 }}>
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
            </div>
          </form>
        )}

        {mode === 'importar' && (
          imported ? (
            <div style={{ textAlign: 'center', padding: '20px 0 4px' }}>
              <div style={{ color: 'var(--green)', display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
                <CheckIcon size={22} />
              </div>
              <div style={{ fontSize: 13.5, color: 'var(--fg)' }}>Documento importado com sucesso.</div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
                Você pode consultá-lo na aba "Documentos".
              </div>
              <button
                onClick={onClose}
                style={{
                  marginTop: 18, padding: '8px 18px', background: 'var(--primary)', color: 'white',
                  border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500, cursor: 'pointer',
                }}
              >
                Concluir
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 12 }}>
              <div>
                <label htmlFor="patientprofile-atividade-2" style={labelStyle}>Atividade</label>
                <input
                  id="patientprofile-atividade-2"
                  type="text"
                  value={importName}
                  onChange={e => setImportName(e.target.value)}
                  placeholder="ex.: Ficha de atividades — sequência lógica"
                  style={inputStyle}
                />
              </div>
              <div>
                <label htmlFor="patientprofile-objetivo-relacionado-opcional-2" style={labelStyle}>Objetivo relacionado (opcional)</label>
                <select
                  id="patientprofile-objetivo-relacionado-opcional-2"
                  value={importObjectiveId}
                  onChange={e => handleObjectiveChange(e.target.value, setImportObjectiveId, setImportProgramName)}
                  style={{ ...inputStyle, appearance: 'none' }}
                >
                  <option value="">Nenhum — atividade livre</option>
                  {objectives.map(o => (
                    <option key={o.id} value={o.id}>{o.name} — {o.program}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="patientprofile-categoria-do-anexo" style={labelStyle}>Categoria do anexo</label>
                <input
                  id="patientprofile-categoria-do-anexo"
                  type="text"
                  list="new-activity-categories"
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  style={inputStyle}
                />
                <datalist id="new-activity-categories">
                  <option value="Atividade (PDF)" />
                  <option value="Plano de atividade" />
                  <option value="Material de apoio" />
                </datalist>
              </div>

              {importError && (
                <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
                  {importError}
                </div>
              )}

              <label
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  padding: '28px 16px', border: '1px dashed var(--border)', borderRadius: 6,
                  cursor: uploading ? 'not-allowed' : 'pointer', color: 'var(--muted)', fontSize: 13,
                  opacity: uploading ? 0.7 : 1,
                }}
              >
                <FileTextIcon size={16} />
                {uploading ? 'Enviando…' : 'Selecionar arquivo PDF'}
                <input type="file" accept="application/pdf" onChange={handleImport} disabled={uploading} style={{ display: 'none' }} />
              </label>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => setMode('escolha')}
                  style={{ padding: '8px 12px', background: 'none', border: 'none', fontSize: 13, color: 'var(--muted)', cursor: 'pointer' }}
                >
                  ← Voltar
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  style={{ padding: '8px 16px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13.5, color: 'var(--fg-2)', cursor: 'pointer' }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}

interface NewAssessmentModalProps {
  patientId: string;
  clinicId: string;
  createdBy: string;
  onClose: () => void;
  onCreated: (assessment: PatientAssessment) => void;
}

const ASSESSMENT_TYPE_SUGGESTIONS = ['VB-MAPP', 'ABLLS-R', 'PEP-3', 'Vineland', 'Avaliação inicial', 'Reavaliação'];
const ASSESSMENT_DOMAIN_SUGGESTIONS = ['Comunicação', 'Habilidades sociais', 'Autocuidado', 'Acadêmico', 'Comportamento', 'Motor'];
const ASSESSMENT_LEVEL_SUGGESTIONS = ['Emergente', 'Nível 1', 'Nível 2', 'Nível 3', 'Adquirido', 'Não avaliado'];

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function NewAssessmentModal({ patientId, clinicId, createdBy, onClose, onCreated }: NewAssessmentModalProps) {
  const [assessmentType, setAssessmentType] = useState('');
  const [domain, setDomain] = useState('');
  const [assessmentDate, setAssessmentDate] = useState(todayIsoDate());
  const [score, setScore] = useState('');
  const [maxScore, setMaxScore] = useState('');
  const [level, setLevel] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessmentType || !assessmentDate) {
      setError('Preencha ao menos o tipo/instrumento e a data.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const input: CreateAssessmentInput = {
        clinicId,
        patientId,
        assessmentType,
        domain,
        assessmentDate,
        score: score === '' ? null : Number(score),
        maxScore: maxScore === '' ? null : Number(maxScore),
        level,
        notes,
        createdBy,
      };
      const created = await createAssessment(input);
      onCreated(created);
    } catch {
      setError('Não foi possível cadastrar a avaliação. Tente novamente.');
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
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Nova avaliação</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="patientprofile-tipo-instrumento" style={labelStyle}>Tipo / instrumento</label>
              <input
                id="patientprofile-tipo-instrumento"
                type="text"
                list="assessment-types"
                value={assessmentType}
                onChange={e => setAssessmentType(e.target.value)}
                placeholder="ex.: VB-MAPP"
                style={inputStyle}
              />
              <datalist id="assessment-types">
                {ASSESSMENT_TYPE_SUGGESTIONS.map(t => <option key={t} value={t} />)}
              </datalist>
            </div>
            <div>
              <label htmlFor="patientprofile-data" style={labelStyle}>Data</label>
              <input id="patientprofile-data" type="date" value={assessmentDate} onChange={e => setAssessmentDate(e.target.value)} style={inputStyle} />
            </div>
          </div>

          <div>
            <label htmlFor="patientprofile-dominio-avaliado-opcional" style={labelStyle}>Domínio avaliado (opcional)</label>
            <input
              id="patientprofile-dominio-avaliado-opcional"
              type="text"
              list="assessment-domains"
              value={domain}
              onChange={e => setDomain(e.target.value)}
              placeholder="ex.: Comunicação"
              style={inputStyle}
            />
            <datalist id="assessment-domains">
              {ASSESSMENT_DOMAIN_SUGGESTIONS.map(d => <option key={d} value={d} />)}
            </datalist>
          </div>

          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="patientprofile-score" style={labelStyle}>Score</label>
              <input id="patientprofile-score" type="number" min={0} value={score} onChange={e => setScore(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="patientprofile-score-maximo" style={labelStyle}>Score máximo</label>
              <input id="patientprofile-score-maximo" type="number" min={0} value={maxScore} onChange={e => setMaxScore(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="patientprofile-nivel" style={labelStyle}>Nível</label>
              <input id="patientprofile-nivel" type="text" list="assessment-levels" value={level} onChange={e => setLevel(e.target.value)} style={inputStyle} />
              <datalist id="assessment-levels">
                {ASSESSMENT_LEVEL_SUGGESTIONS.map(l => <option key={l} value={l} />)}
              </datalist>
            </div>
          </div>

          <div>
            <label htmlFor="patientprofile-notas-qualitativas-opcional" style={labelStyle}>Notas qualitativas (opcional)</label>
            <textarea
              id="patientprofile-notas-qualitativas-opcional"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Observações sobre a aplicação, contexto, comportamento durante a avaliação…"
              rows={4}
              style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6, fontFamily: 'inherit' }}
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

type Tab = 'resumo' | 'atendimentos' | 'objetivos' | 'atividades' | 'perfil' | 'avaliacoes' | 'relatorios' | 'documentos';

const TABS: { id: Tab; label: string }[] = [
  { id: 'resumo', label: 'Resumo' },
  { id: 'atendimentos', label: 'Atendimentos' },
  { id: 'objetivos', label: 'Objetivos' },
  { id: 'atividades', label: 'Atividades' },
  { id: 'perfil', label: 'Perfil do aluno' },
  { id: 'avaliacoes', label: 'Avaliações' },
  { id: 'relatorios', label: 'Relatórios' },
  { id: 'documentos', label: 'Documentos' },
];

const STATUS_CFG = {
  'em-andamento': { label: 'Em andamento', bg: 'var(--teal-light)', color: 'var(--teal)', border: '#B8DADA' },
  adquirido: { label: 'Adquirido', bg: 'var(--green-light)', color: 'var(--green)', border: '#B8D8C8' },
  introduzido: { label: 'Introduzido', bg: 'var(--amber-light)', color: 'var(--amber)', border: '#F0DCAA' },
  'em-espera': { label: 'Em espera', bg: '#F3F3F5', color: 'var(--muted)', border: 'var(--border)' },
};

function MiniSparkline({ scores }: { scores: number[] }) {
  const max = 100;
  const w = 40;
  const h = 16;

  if (scores.length === 0) {
    return <span style={{ fontSize: 11, color: 'var(--muted)' }}>—</span>;
  }

  if (scores.length === 1) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
          <circle cx={w / 2} cy={h - (scores[0] / max) * h} r="2" fill="var(--teal)" />
        </svg>
        <span style={{ color: 'var(--muted)', fontSize: 11 }}>→</span>
      </div>
    );
  }

  const pts = scores.map((s, i) => ({
    x: (i / (scores.length - 1)) * w,
    y: h - (s / max) * h,
  }));
  const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const trend = last.y < prev.y ? 'up' : last.y > prev.y ? 'down' : 'flat';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <path d={path} fill="none" stroke="var(--teal)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={last.x} cy={last.y} r="2" fill="var(--teal)" />
      </svg>
      <span style={{ color: trend === 'up' ? 'var(--green)' : trend === 'down' ? 'var(--red)' : 'var(--muted)', fontSize: 11 }}>
        {trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→'}
      </span>
    </div>
  );
}

function ProgressBar({ value, target }: { value: number; target: number }) {
  const pct = Math.min((value / target) * 100, 100);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div
        style={{
          flex: 1,
          height: 4,
          background: 'var(--border)',
          borderRadius: 2,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: value >= target ? 'var(--green)' : 'var(--primary)',
            borderRadius: 2,
            transition: 'width 0.4s ease',
          }}
        />
      </div>
      <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap', minWidth: 36 }}>
        {value}%
      </span>
    </div>
  );
}

export default function PatientProfile({ patient, profile, onBack, onNewSession, onPatientUpdated }: PatientProfileProps) {
  const [tab, setTab] = useState<Tab>('resumo');
  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showEditPatient, setShowEditPatient] = useState(false);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<string[]>([]);
  const [showNewObjective, setShowNewObjective] = useState(false);
  const [editingObjective, setEditingObjective] = useState<Objective | null>(null);
  const withPatient = (obj: Objective) => ({ ...obj, patientId: patient.id, patientName: patient.name });

  const [activities, setActivities] = useState<Activity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(true);
  const [activitiesError, setActivitiesError] = useState('');
  const [dismissedActivitySuggestions, setDismissedActivitySuggestions] = useState<string[]>([]);
  const [showProfileContext, setShowProfileContext] = useState(false);
  const [newActivityInitialObjectiveId, setNewActivityInitialObjectiveId] = useState<string | undefined>(undefined);
  const [showNewActivity, setShowNewActivity] = useState(false);
  const [deletingActivityId, setDeletingActivityId] = useState<string | null>(null);

  const [assessments, setAssessments] = useState<PatientAssessment[]>([]);
  const [loadingAssessments, setLoadingAssessments] = useState(true);
  const [assessmentsError, setAssessmentsError] = useState('');
  const [showNewAssessment, setShowNewAssessment] = useState(false);
  const [deletingAssessmentId, setDeletingAssessmentId] = useState<string | null>(null);

  const [reports, setReports] = useState<SavedReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [reportsError, setReportsError] = useState('');

  const [profileNotes, setProfileNotes] = useState('');
  const [anamnesis, setAnamnesis] = useState('');
  const [loadingProfileNotes, setLoadingProfileNotes] = useState(true);
  const [profileNotesError, setProfileNotesError] = useState('');
  const [savingProfileNotes, setSavingProfileNotes] = useState(false);
  const [profileNotesSaved, setProfileNotesSaved] = useState(false);

  // Quem chega nesta tela já passou pelo RLS de patients_select — um(a)
  // aplicador(a) só a alcança para os próprios pacientes, então qualquer
  // profile logado aqui já tem permissão de editar (mesma lógica já usada
  // pelo campo "Responsável" do EditPatientModal, sem checagem de role).
  const canEditPatient = !!profile;
  const suggestions = computeObjectiveSuggestions(objectives);
  const activitySuggestions = computeActivitySuggestions(objectives, activities);

  const openNewActivity = (objectiveId?: string) => {
    setNewActivityInitialObjectiveId(objectiveId);
    setShowNewActivity(true);
  };

  const handleDeleteActivity = async (activity: Activity) => {
    if (!window.confirm(`Excluir a atividade "${activity.name}"?`)) return;
    setDeletingActivityId(activity.id);
    try {
      await deleteActivity(activity.id);
      setActivities(prev => prev.filter(a => a.id !== activity.id));
      if (profile) logEvent(profile.id, profile.clinicId, 'Excluiu atividade', 'activity', activity.id, { patientId: patient.id, name: activity.name });
    } catch {
      setActivitiesError('Não foi possível excluir a atividade. Tente novamente.');
    } finally {
      setDeletingActivityId(null);
    }
  };

  const handleDeleteAssessment = async (assessment: PatientAssessment) => {
    if (!window.confirm(`Excluir a avaliação "${assessment.assessmentType}" de ${formatFullDate(assessment.assessmentDate)}?`)) return;
    setDeletingAssessmentId(assessment.id);
    try {
      await deleteAssessment(assessment.id);
      setAssessments(prev => prev.filter(a => a.id !== assessment.id));
      if (profile) logEvent(profile.id, profile.clinicId, 'Excluiu avaliação', 'patient_assessment', assessment.id, { patientId: patient.id, type: assessment.assessmentType });
    } catch {
      setAssessmentsError('Não foi possível excluir a avaliação. Tente novamente.');
    } finally {
      setDeletingAssessmentId(null);
    }
  };

  const handleDownloadActivityAttachment = async (activity: Activity) => {
    if (!activity.attachmentStoragePath) return;
    try {
      const url = await getAttachmentDownloadUrl(activity.attachmentStoragePath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setActivitiesError('Não foi possível gerar o link de download.');
    }
  };

  useEffect(() => {
    setLoading(true);
    setLoadError('');
    Promise.all([listObjectivesForPatient(patient.id), listSessionsForPatient(patient.id)])
      .then(([objs, sess]) => {
        setObjectives(objs);
        setSessions(sess);
      })
      .catch(() => setLoadError('Não foi possível carregar os dados do paciente.'))
      .finally(() => setLoading(false));
  }, [patient.id]);

  useEffect(() => {
    if (tab !== 'atividades') return;
    setLoadingActivities(true);
    setActivitiesError('');
    listActivitiesForPatient(patient.id)
      .then(setActivities)
      .catch(() => setActivitiesError('Não foi possível carregar as atividades.'))
      .finally(() => setLoadingActivities(false));
  }, [tab, patient.id]);

  useEffect(() => {
    if (tab !== 'avaliacoes') return;
    setLoadingAssessments(true);
    setAssessmentsError('');
    listAssessmentsForPatient(patient.id)
      .then(setAssessments)
      .catch(() => setAssessmentsError('Não foi possível carregar as avaliações.'))
      .finally(() => setLoadingAssessments(false));
  }, [tab, patient.id]);

  useEffect(() => {
    if (tab !== 'relatorios') return;
    setLoadingReports(true);
    setReportsError('');
    listReportsForPatient(patient.id)
      .then(setReports)
      .catch(() => setReportsError('Não foi possível carregar os relatórios.'))
      .finally(() => setLoadingReports(false));
  }, [tab, patient.id]);

  useEffect(() => {
    if (tab !== 'perfil' && tab !== 'atividades') return;
    setLoadingProfileNotes(true);
    setProfileNotesError('');
    getPatientProfileNotes(patient.id)
      .then(data => {
        setProfileNotes(data.profileNotes);
        setAnamnesis(data.anamnesis);
      })
      .catch(() => setProfileNotesError('Não foi possível carregar o perfil do aluno.'))
      .finally(() => setLoadingProfileNotes(false));
  }, [tab, patient.id]);

  const handleSaveProfileNotes = async () => {
    setSavingProfileNotes(true);
    setProfileNotesError('');
    try {
      await updatePatientProfileNotes(patient.id, { profileNotes, anamnesis });
      if (profile) logEvent(profile.id, profile.clinicId, 'Editou perfil do aluno', 'patient', patient.id, { name: patient.name });
      setProfileNotesSaved(true);
    } catch {
      setProfileNotesError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSavingProfileNotes(false);
    }
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Top header */}
      <div
        style={{
          padding: '20px 32px 0',
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
          flexShrink: 0,
        }}
      >
        {/* Back */}
        <button
          onClick={onBack}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'none',
            border: 'none',
            color: 'var(--muted)',
            fontSize: 12.5,
            cursor: 'pointer',
            padding: '0 0 14px',
            transition: 'color 0.1s',
          }}
          onMouseEnter={e => (e.currentTarget.style.color = 'var(--fg)')}
          onMouseLeave={e => (e.currentTarget.style.color = 'var(--muted)')}
        >
          <ArrowLeftIcon size={13} />
          Pacientes
        </button>

        {/* Patient info */}
        <div
          className="header-wrap"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: `${avatarColorFor(patient.id)}1F`,
                color: avatarColorFor(patient.id),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 14,
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              {patient.initials}
            </div>
            <div>
              <h1
                style={{
                  fontSize: 18,
                  fontWeight: 500,
                  fontFamily: "'Lora', serif",
                  color: 'var(--fg)',
                  margin: '0 0 4px',
                }}
              >
                {patient.name}
              </h1>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {patient.age} anos · {patient.level} · Desde {patient.startDate}
              </div>
              <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
                Responsável: {patient.guardian} · Aplicador(a): {patient.aplicador}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setShowEditPatient(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                background: 'none',
                border: '1px solid var(--border)',
                borderRadius: 5,
                fontSize: 13,
                color: 'var(--fg-2)',
                cursor: 'pointer',
              }}
            >
              <EditIcon size={13} />
              Editar
            </button>
            <button
              onClick={onNewSession}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 14px',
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
        </div>

        {/* Tabs */}
        <div className="tabs-scroll" style={{ display: 'flex', gap: 0 }}>
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                padding: '8px 16px',
                background: 'none',
                border: 'none',
                borderBottom: `2px solid ${tab === t.id ? 'var(--primary)' : 'transparent'}`,
                color: tab === t.id ? 'var(--primary)' : 'var(--muted)',
                fontSize: 13.5,
                fontWeight: tab === t.id ? 500 : 400,
                cursor: 'pointer',
                transition: 'color 0.1s, border-color 0.1s',
                marginBottom: -1,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div style={{ flex: 1, overflow: 'auto', padding: '28px 32px' }}>
        {loading ? (
          <div style={{ maxWidth: 780, padding: '48px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
            Carregando…
          </div>
        ) : loadError ? (
          <div style={{ maxWidth: 780, padding: '48px 0', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
            {loadError}
          </div>
        ) : (
          <>
        {tab === 'resumo' && (
          <div className="grid-responsive" style={{ maxWidth: 780, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
            {/* Objectives overview */}
            <div style={{ gridColumn: '1 / -1' }}>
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
                Objetivos ativos
              </div>
              {objectives.filter(o => o.status !== 'em-espera').length === 0 ? (
                <div
                  style={{
                    padding: '32px 20px',
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 7,
                    textAlign: 'center',
                    color: 'var(--muted)',
                    fontSize: 13.5,
                  }}
                >
                  {objectives.length === 0 ? 'Nenhum objetivo cadastrado para este paciente.' : 'Nenhum objetivo ativo no momento.'}
                  <br />
                  <span style={{ fontSize: 12, marginTop: 4, display: 'block' }}>
                    {objectives.length === 0
                      ? 'Adicione programas e objetivos terapêuticos para começar.'
                      : `${objectives.length} ${objectives.length === 1 ? 'objetivo está' : 'objetivos estão'} em espera — ative na aba Objetivos para registrar atendimentos.`}
                  </span>
                </div>
              ) : (
                <div
                  className="table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-label="Objetivos do paciente"
                  style={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 7,
                    overflowX: 'auto',
                    overflowY: 'hidden',
                  }}
                >
                  {objectives.filter(o => o.status !== 'em-espera').map((obj, i) => {
                    const cfg = STATUS_CFG[obj.status];
                    const lastScore = obj.recentScores[obj.recentScores.length - 1];
                    return (
                      <div
                        key={obj.id}
                        className="card-row"
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 100px 140px 60px',
                          minWidth: 460,
                          alignItems: 'center',
                          padding: '11px 16px',
                          gap: 12,
                          borderBottom:
                            i < objectives.filter(o => o.status !== 'em-espera').length - 1
                              ? '1px solid var(--border-light)'
                              : 'none',
                        }}
                      >
                        <div className="cr-main">
                          <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>
                            {obj.name}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{obj.program}</div>
                        </div>
                        <div className="cr-side">
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 7px',
                              borderRadius: 3,
                              fontSize: 11,
                              fontWeight: 500,
                              background: cfg.bg,
                              color: cfg.color,
                              border: `1px solid ${cfg.border}`,
                            }}
                          >
                            {cfg.label}
                          </span>
                        </div>
                        <div className="cr-full">
                          {obj.status === 'adquirido' ? (
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4,
                                color: 'var(--green)',
                                fontSize: 12.5,
                              }}
                            >
                              <CheckIcon size={13} />
                              Meta atingida
                            </div>
                          ) : lastScore === undefined ? (
                            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Sem registros</span>
                          ) : (
                            <ProgressBar value={lastScore} target={obj.target} />
                          )}
                        </div>
                        <div className="cr-hide">
                          <MiniSparkline scores={obj.recentScores} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent sessions */}
            <div style={{ gridColumn: '1 / -1' }}>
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
                Últimos atendimentos
              </div>
              {sessions.length === 0 ? (
                <div
                  style={{
                    padding: '32px 20px',
                    background: 'var(--surface)',
                    border: '1px dashed var(--border)',
                    borderRadius: 7,
                    textAlign: 'center',
                    color: 'var(--muted)',
                    fontSize: 13.5,
                  }}
                >
                  Nenhum atendimento registrado ainda.
                </div>
              ) : (
                <div
                  style={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 7,
                    overflow: 'hidden',
                  }}
                >
                  {sessions.map((s, i) => (
                    <div
                      key={s.id}
                      style={{
                        padding: '12px 16px',
                        borderBottom: i < sessions.length - 1 ? '1px solid var(--border-light)' : 'none',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          marginBottom: 4,
                        }}
                      >
                        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                          <span style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>
                            {s.date}
                          </span>
                          <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                            {s.aplicador} · {s.duration} min
                          </span>
                        </div>
                        {s.pending && (
                          <span
                            style={{
                              fontSize: 11,
                              color: 'var(--amber)',
                              background: 'var(--amber-light)',
                              border: '1px solid #F0DCBC',
                              borderRadius: 3,
                              padding: '1px 6px',
                            }}
                          >
                            Pendente
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 4 }}>
                        {s.programs.join(' · ')}
                      </div>
                      {s.notes && (
                        <div
                          style={{
                            fontSize: 12.5,
                            color: 'var(--fg-2)',
                            borderLeft: '2px solid var(--border)',
                            paddingLeft: 10,
                            fontStyle: 'italic',
                          }}
                        >
                          {s.notes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'atendimentos' && (
          <div style={{ maxWidth: 780 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 16,
              }}
            >
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {sessions.length} atendimentos registrados
              </div>
              <button
                onClick={onNewSession}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '6px 12px',
                  background: 'var(--primary)',
                  color: 'white',
                  border: 'none',
                  borderRadius: 4,
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                <PlusIcon size={12} />
                Registrar atendimento
              </button>
            </div>
            {sessions.length === 0 ? (
              <div
                style={{
                  padding: '64px 20px',
                  background: 'var(--surface)',
                  border: '1px dashed var(--border)',
                  borderRadius: 7,
                  textAlign: 'center',
                  color: 'var(--muted)',
                }}
              >
                <FileTextIcon size={28} />
                <div style={{ marginTop: 12, fontSize: 14 }}>Nenhum atendimento registrado</div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  O histórico de atendimentos aparecerá aqui.
                </div>
              </div>
            ) : (
              <div
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 7,
                  overflow: 'hidden',
                }}
              >
                {sessions.map((s, i) => (
                  <div
                    key={s.id}
                    style={{
                      padding: '14px 18px',
                      borderBottom: i < sessions.length - 1 ? '1px solid var(--border-light)' : 'none',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: 6,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                        <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)' }}>
                          {s.date}
                        </span>
                        <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                          {s.aplicador}
                        </span>
                        <span
                          style={{
                            fontSize: 12,
                            color: 'var(--muted)',
                            background: 'var(--bg)',
                            border: '1px solid var(--border)',
                            borderRadius: 3,
                            padding: '1px 7px',
                          }}
                        >
                          {s.duration} min
                        </span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                      {s.programs.map(prog => (
                        <span
                          key={prog}
                          style={{
                            fontSize: 11.5,
                            color: 'var(--fg-2)',
                            background: 'var(--bg)',
                            border: '1px solid var(--border-light)',
                            borderRadius: 3,
                            padding: '2px 7px',
                          }}
                        >
                          {prog}
                        </span>
                      ))}
                    </div>
                    {s.notes && (
                      <div style={{ fontSize: 12.5, color: 'var(--muted)', fontStyle: 'italic' }}>
                        {s.notes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'objetivos' && (
          <div style={{ maxWidth: 780 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {objectives.length} {objectives.length === 1 ? 'objetivo' : 'objetivos'} ·{' '}
                {objectives.filter(o => o.status !== 'em-espera').length} ativos
              </div>
              <button
                onClick={() => setShowNewObjective(true)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px',
                  background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5,
                  fontSize: 13, fontWeight: 500, cursor: 'pointer', flexShrink: 0,
                }}
              >
                <PlusIcon size={13} />
                Novo objetivo
              </button>
            </div>
            {suggestions.filter(s => !dismissedSuggestions.includes(s.id)).length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <div style={{ color: 'var(--primary)' }}><TargetIcon size={16} /></div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--fg)' }}>Sugestões de atividade</div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>
                  Baseadas nos dados já registrados desse paciente — não substituem a avaliação do profissional.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {suggestions.filter(s => !dismissedSuggestions.includes(s.id)).map(s => (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px',
                        background: 'var(--primary-light)', border: '1px solid var(--border-light)', borderRadius: 10,
                      }}
                    >
                      <div
                        style={{
                          width: 34, height: 34, borderRadius: '50%', background: 'var(--surface)',
                          color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <TargetIcon size={16} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--fg)', lineHeight: 1.45 }}>
                        {s.message}
                      </div>
                      <button
                        onClick={() => setDismissedSuggestions(prev => [...prev, s.id])}
                        style={{
                          background: 'none', border: '1px solid var(--border)', color: 'var(--muted)',
                          cursor: 'pointer', fontSize: 12.5, padding: '6px 10px', borderRadius: 5, flexShrink: 0,
                        }}
                      >
                        Dispensar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {objectives.length === 0 ? (
              <div
                style={{
                  padding: '64px 20px',
                  background: 'var(--surface)',
                  border: '1px dashed var(--border)',
                  borderRadius: 7,
                  textAlign: 'center',
                  color: 'var(--muted)',
                }}
              >
                <div style={{ fontSize: 14 }}>Nenhum objetivo cadastrado</div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  Adicione programas terapêuticos para acompanhar a evolução — use "Novo objetivo", acima.
                </div>
              </div>
            ) : (
              <>
                {(['em-andamento', 'introduzido', 'adquirido', 'em-espera'] as const).map(status => {
                  const group = objectives.filter(o => o.status === status);
                  if (group.length === 0) return null;
                  const cfg = STATUS_CFG[status];
                  return (
                    <div key={status} style={{ marginBottom: 24 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          marginBottom: 10,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            letterSpacing: '0.07em',
                            textTransform: 'uppercase',
                            color: cfg.color,
                          }}
                        >
                          {cfg.label}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            background: cfg.bg,
                            color: cfg.color,
                            border: `1px solid ${cfg.border}`,
                            borderRadius: 10,
                            padding: '0 6px',
                            fontWeight: 500,
                          }}
                        >
                          {group.length}
                        </span>
                      </div>
                      <div
                        className="table-scroll"
                        tabIndex={0}
                        role="region"
                        aria-label={`Objetivos — ${cfg.label}`}
                        style={{
                          background: 'var(--surface)',
                          border: '1px solid var(--border)',
                          borderRadius: 7,
                          overflowX: 'auto',
                          overflowY: 'hidden',
                        }}
                      >
                        {group.map((obj, i) => {
                          const lastScore = obj.recentScores[obj.recentScores.length - 1];
                          return (
                            <div
                              key={obj.id}
                              className="card-row"
                              style={{
                                padding: '12px 16px',
                                borderBottom: i < group.length - 1 ? '1px solid var(--border-light)' : 'none',
                                display: 'grid',
                                gridTemplateColumns: '1fr 150px 56px 150px',
                                minWidth: 600,
                                gap: 12,
                                alignItems: 'center',
                              }}
                            >
                              <div className="cr-main">
                                <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', marginBottom: 2 }}>
                                  {obj.name}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                  {obj.program} · última sessão {obj.lastSession}
                                </div>
                              </div>
                              <div className="cr-full">
                                {obj.status === 'adquirido' ? (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--green)', fontSize: 12.5 }}>
                                    <CheckIcon size={12} /> Adquirido
                                  </div>
                                ) : obj.status === 'em-espera' ? (
                                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Aguardando início</span>
                                ) : lastScore === undefined ? (
                                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>Sem registros</span>
                                ) : (
                                  <ProgressBar value={lastScore} target={obj.target} />
                                )}
                              </div>
                              <div className="cr-hide">
                                {obj.status !== 'em-espera' && (
                                  <MiniSparkline scores={obj.recentScores} />
                                )}
                              </div>
                              <div className="cr-full">
                              <ObjectiveActions
                                objective={withPatient(obj)}
                                profile={profile}
                                onStatusChanged={status => setObjectives(prev => prev.map(o => (o.id === obj.id ? { ...o, status } : o)))}
                                onDeleted={() => setObjectives(prev => prev.filter(o => o.id !== obj.id))}
                                onEdit={() => setEditingObjective(obj)}
                              />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {showNewObjective && (
              <NewObjectiveModal
                patients={[patient]}
                onClose={() => setShowNewObjective(false)}
                onCreated={created => {
                  setObjectives(prev => [...prev, ...created]);
                  showToast('Objetivo cadastrado.');
                  if (profile) {
                    for (const objective of created) {
                      logEvent(profile.id, profile.clinicId, 'Cadastrou objetivo', 'objective', objective.id, { patientId: patient.id, name: objective.name });
                    }
                  }
                  setShowNewObjective(false);
                }}
              />
            )}

            {editingObjective && (
              <EditObjectiveModal
                objective={withPatient(editingObjective)}
                onClose={() => setEditingObjective(null)}
                onSaved={updated => {
                  setObjectives(prev => prev.map(o => (o.id === updated.id ? { ...o, name: updated.name, program: updated.program, status: updated.status, target: updated.target } : o)));
                  showToast('Alterações do objetivo salvas.');
                  if (profile) {
                    logEvent(profile.id, profile.clinicId, 'Editou objetivo', 'objective', updated.id, { patientId: patient.id, name: updated.name });
                  }
                  setEditingObjective(null);
                }}
              />
            )}
          </div>
        )}

        {tab === 'atividades' && (
          <div style={{ maxWidth: 780 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {activities.length} atividades cadastradas
              </div>
              <button
                onClick={() => openNewActivity()}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px',
                  background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5,
                  fontSize: 13, fontWeight: 500, cursor: 'pointer',
                }}
              >
                <PlusIcon size={13} />
                Nova atividade
              </button>
            </div>

            <div style={{ marginBottom: 20 }}>
              <button
                onClick={() => setShowProfileContext(prev => !prev)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
                  color: 'var(--primary)', fontSize: 12.5, fontWeight: 500, cursor: 'pointer', padding: '6px 0', minHeight: 32, marginBottom: showProfileContext ? 4 : 0,
                }}
              >
                <span style={{ display: 'inline-flex', transform: showProfileContext ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>
                  <ChevronDownIcon size={12} />
                </span>
                Perfil do aluno e anamnese (contexto para decidir a atividade)
              </button>
              {showProfileContext && (
                <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 7, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {loadingProfileNotes ? (
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Carregando…</div>
                  ) : (
                    <>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 4 }}>
                          Perfil do aluno
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--fg-2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                          {profileNotes || 'Nada registrado ainda — ver aba "Perfil do aluno".'}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 4 }}>
                          Anamnese
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--fg-2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                          {anamnesis || 'Nada registrado ainda — ver aba "Perfil do aluno".'}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {activitySuggestions.filter(s => !dismissedActivitySuggestions.includes(s.id)).length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <div style={{ color: 'var(--primary)' }}><TargetIcon size={16} /></div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--fg)' }}>Sugestões de atividade</div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12 }}>
                  Objetivos em andamento ou adquiridos sem nenhuma atividade registrada ainda — considere o perfil do
                  aluno acima ao criar. Não substitui a avaliação do profissional.
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {activitySuggestions.filter(s => !dismissedActivitySuggestions.includes(s.id)).map(s => (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px',
                        background: 'var(--primary-light)', border: '1px solid var(--border-light)', borderRadius: 10,
                      }}
                    >
                      <div
                        style={{
                          width: 34, height: 34, borderRadius: '50%', background: 'var(--surface)',
                          color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <TargetIcon size={16} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--fg)', lineHeight: 1.45 }}>
                        {s.message}
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                        <button
                          onClick={() => openNewActivity(s.objectiveId)}
                          style={{
                            padding: '6px 12px', background: 'var(--primary)', color: 'white',
                            border: 'none', borderRadius: 5, fontSize: 12.5, fontWeight: 500, cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Criar atividade
                        </button>
                        <button
                          onClick={() => setDismissedActivitySuggestions(prev => [...prev, s.id])}
                          style={{
                            background: 'none', border: '1px solid var(--border)', color: 'var(--muted)',
                            cursor: 'pointer', fontSize: 12.5, padding: '6px 10px', borderRadius: 5,
                          }}
                        >
                          Dispensar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {loadingActivities ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                Carregando…
              </div>
            ) : activitiesError ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
                {activitiesError}
              </div>
            ) : activities.length === 0 ? (
              <div
                style={{
                  padding: '64px 20px', background: 'var(--surface)', border: '1px dashed var(--border)',
                  borderRadius: 7, textAlign: 'center', color: 'var(--muted)',
                }}
              >
                <TargetIcon size={26} />
                <div style={{ marginTop: 10, fontSize: 14 }}>Nenhuma atividade cadastrada</div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  Crie uma atividade ou importe um PDF pronto para começar.
                </div>
              </div>
            ) : (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
                {activities.map((a, i) => (
                  <div
                    key={a.id}
                    style={{
                      display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 16px',
                      borderBottom: i < activities.length - 1 ? '1px solid var(--border-light)' : 'none',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>{a.name}</span>
                        <span
                          style={{
                            fontSize: 10.5, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.04em',
                            color: a.source === 'importada' ? 'var(--teal)' : 'var(--muted)',
                            background: a.source === 'importada' ? 'var(--teal-light)' : 'var(--bg)',
                            border: `1px solid ${a.source === 'importada' ? '#B8DADA' : 'var(--border)'}`,
                            borderRadius: 3, padding: '1px 6px',
                          }}
                        >
                          {a.source === 'importada' ? 'Importada' : 'Manual'}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: a.description ? 4 : 0 }}>
                        {a.objectiveName ? `${a.objectiveName} · ` : ''}{a.programName || 'Sem programa vinculado'}
                      </div>
                      {a.description && (
                        <div style={{ fontSize: 12.5, color: 'var(--fg-2)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                          {a.description}
                        </div>
                      )}
                    </div>
                    {a.attachmentStoragePath && (
                      <button
                        onClick={() => handleDownloadActivityAttachment(a)}
                        aria-label="Baixar PDF"
                        title="Baixar PDF"
                        style={{ padding: 6, background: 'none', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--fg-2)', cursor: 'pointer', display: 'flex', flexShrink: 0 }}
                      >
                        <DownloadIcon size={13} />
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteActivity(a)}
                      disabled={deletingActivityId === a.id}
                      aria-label="Excluir atividade"
                      title="Excluir atividade"
                      style={{
                        padding: 6, background: 'none', border: '1px solid var(--border)', borderRadius: 4,
                        color: 'var(--red)', cursor: deletingActivityId === a.id ? 'not-allowed' : 'pointer',
                        opacity: deletingActivityId === a.id ? 0.5 : 1, display: 'flex', flexShrink: 0,
                      }}
                    >
                      <TrashIcon size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'relatorios' && (
          <div style={{ maxWidth: 780 }}>
            {loadingReports ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                Carregando…
              </div>
            ) : reportsError ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
                {reportsError}
              </div>
            ) : reports.length === 0 ? (
              <div
                style={{
                  padding: '64px 20px',
                  background: 'var(--surface)',
                  border: '1px dashed var(--border)',
                  borderRadius: 7,
                  textAlign: 'center',
                  color: 'var(--muted)',
                }}
              >
                <FileTextIcon size={28} />
                <div style={{ marginTop: 12, fontSize: 14 }}>Nenhum relatório salvo</div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  Gere e salve um relatório de evolução na tela "Relatórios" para vê-lo aqui.
                </div>
              </div>
            ) : (
              <div
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 7,
                  overflow: 'hidden',
                }}
              >
                {reports.map((r, i) => (
                  <div
                    key={r.id}
                    style={{
                      padding: '14px 18px',
                      borderBottom: i < reports.length - 1 ? '1px solid var(--border-light)' : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6, gap: 12 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>
                        {formatFullDate(r.periodStart)} a {formatFullDate(r.periodEnd)}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', flexShrink: 0, whiteSpace: 'nowrap' }}>
                        Gerado em {formatFullDate(r.createdAt)} · {r.generatedByName}
                      </div>
                    </div>
                    {r.analysis ? (
                      <div
                        style={{
                          fontSize: 12.5,
                          color: 'var(--fg-2)',
                          borderLeft: '2px solid var(--border)',
                          paddingLeft: 10,
                          lineHeight: 1.6,
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {r.analysis}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: 'var(--muted)', fontStyle: 'italic' }}>
                        Sem análise registrada.
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'perfil' && (
          <div style={{ maxWidth: 780, display: 'flex', flexDirection: 'column', gap: 24 }}>
            {loadingProfileNotes ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                Carregando…
              </div>
            ) : (
              <>
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '18px' }}>
                  <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', marginBottom: 4 }}>
                    Perfil do aluno
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 12 }}>
                    Rotinas, preferências, comunicação, interesses — texto livre, sem estrutura fixa.
                  </div>
                  <textarea
                    value={profileNotes}
                    onChange={e => { setProfileNotes(e.target.value); setProfileNotesSaved(false); }}
                    disabled={!canEditPatient}
                    placeholder="Descreva o perfil do aluno…"
                    rows={6}
                    style={{
                      width: '100%', padding: '10px 12px', border: '1px solid var(--border)',
                      borderRadius: 5, fontSize: 13.5, color: 'var(--fg)', background: 'var(--bg)',
                      outline: 'none', resize: 'vertical', lineHeight: 1.7, fontFamily: 'inherit',
                    }}
                  />
                </div>

                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '18px' }}>
                  <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', marginBottom: 4 }}>
                    Anamnese
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 12 }}>
                    Histórico relevante trazido pela família/paciente — texto livre, sem estrutura fixa.
                  </div>
                  <textarea
                    value={anamnesis}
                    onChange={e => { setAnamnesis(e.target.value); setProfileNotesSaved(false); }}
                    disabled={!canEditPatient}
                    placeholder="Descreva a anamnese…"
                    rows={6}
                    style={{
                      width: '100%', padding: '10px 12px', border: '1px solid var(--border)',
                      borderRadius: 5, fontSize: 13.5, color: 'var(--fg)', background: 'var(--bg)',
                      outline: 'none', resize: 'vertical', lineHeight: 1.7, fontFamily: 'inherit',
                    }}
                  />
                </div>

                {profileNotesError && (
                  <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
                    {profileNotesError}
                  </div>
                )}

                {canEditPatient && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12 }}>
                    {profileNotesSaved && <span style={{ fontSize: 12.5, color: 'var(--green)' }}>Salvo.</span>}
                    <button
                      onClick={handleSaveProfileNotes}
                      disabled={savingProfileNotes}
                      style={{
                        padding: '8px 18px', background: 'var(--primary)', color: 'white',
                        border: 'none', borderRadius: 5, fontSize: 13, fontWeight: 500,
                        cursor: savingProfileNotes ? 'not-allowed' : 'pointer', opacity: savingProfileNotes ? 0.7 : 1,
                      }}
                    >
                      {savingProfileNotes ? 'Salvando…' : 'Salvar'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'documentos' && (
          <div style={{ maxWidth: 780 }}>
            <AttachmentsPanel
              clinicId={profile?.clinicId ?? ''}
              patientId={patient.id}
              uploadedBy={profile?.id ?? ''}
              canManage={canEditPatient}
            />
          </div>
        )}

        {tab === 'avaliacoes' && (
          <div style={{ maxWidth: 780 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {assessments.length} avaliações registradas
              </div>
              <button
                onClick={() => setShowNewAssessment(true)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px',
                  background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5,
                  fontSize: 13, fontWeight: 500, cursor: 'pointer',
                }}
              >
                <PlusIcon size={13} />
                Nova avaliação
              </button>
            </div>

            {loadingAssessments ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                Carregando…
              </div>
            ) : assessmentsError ? (
              <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
                {assessmentsError}
              </div>
            ) : assessments.length === 0 ? (
              <div
                style={{
                  padding: '64px 20px', background: 'var(--surface)', border: '1px dashed var(--border)',
                  borderRadius: 7, textAlign: 'center', color: 'var(--muted)',
                }}
              >
                <ClipboardIcon size={26} />
                <div style={{ marginTop: 10, fontSize: 14 }}>Nenhuma avaliação registrada</div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  Registre uma avaliação formal (VB-MAPP, ABLLS-R, reavaliação…) para acompanhar a evolução.
                </div>
              </div>
            ) : (
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
                {assessments.map((a, i) => (
                  <div
                    key={a.id}
                    style={{
                      padding: '14px 18px',
                      borderBottom: i < assessments.length - 1 ? '1px solid var(--border-light)' : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>{a.assessmentType}</span>
                        {a.domain && (
                          <span
                            style={{
                              fontSize: 11.5, color: 'var(--fg-2)', background: 'var(--bg)',
                              border: '1px solid var(--border-light)', borderRadius: 3, padding: '1px 7px',
                            }}
                          >
                            {a.domain}
                          </span>
                        )}
                        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>{formatFullDate(a.assessmentDate)}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        {a.score !== null && (
                          <span style={{ fontSize: 12.5, color: 'var(--fg-2)' }}>
                            {a.score}{a.maxScore !== null ? ` / ${a.maxScore}` : ''}
                          </span>
                        )}
                        {a.level && (
                          <span
                            style={{
                              fontSize: 11, fontWeight: 500, color: 'var(--teal)', background: 'var(--teal-light)',
                              border: '1px solid #B8DADA', borderRadius: 3, padding: '1px 7px',
                            }}
                          >
                            {a.level}
                          </span>
                        )}
                        <button
                          onClick={() => handleDeleteAssessment(a)}
                          disabled={deletingAssessmentId === a.id}
                          aria-label="Excluir avaliação"
                          title="Excluir avaliação"
                          style={{
                            padding: 5, background: 'none', border: '1px solid var(--border)', borderRadius: 4,
                            color: 'var(--red)', cursor: deletingAssessmentId === a.id ? 'not-allowed' : 'pointer',
                            opacity: deletingAssessmentId === a.id ? 0.5 : 1, display: 'flex',
                          }}
                        >
                          <TrashIcon size={12} />
                        </button>
                      </div>
                    </div>
                    {a.notes && (
                      <div style={{ fontSize: 12.5, color: 'var(--fg-2)', borderLeft: '2px solid var(--border)', paddingLeft: 10, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                        {a.notes}
                      </div>
                    )}
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6 }}>
                      Registrado por {a.createdByName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
          </>
        )}
      </div>

      {showEditPatient && (
        <EditPatientModal
          patientId={patient.id}
          canReassignAplicador={profile?.role === 'admin' || profile?.role === 'supervisor'}
          onClose={() => setShowEditPatient(false)}
          onSaved={updated => {
            onPatientUpdated(updated);
            if (profile) logEvent(profile.id, profile.clinicId, 'Editou paciente', 'patient', updated.id, { name: updated.name });
            setShowEditPatient(false);
          }}
        />
      )}

      {showNewActivity && (
        <NewActivityModal
          patientId={patient.id}
          clinicId={profile?.clinicId ?? ''}
          uploadedBy={profile?.id ?? ''}
          objectives={objectives}
          initialObjectiveId={newActivityInitialObjectiveId}
          onClose={() => setShowNewActivity(false)}
          onCreated={created => {
            setActivities(prev => [created, ...prev]);
            if (profile) logEvent(profile.id, profile.clinicId, 'Cadastrou atividade', 'activity', created.id, { patientId: patient.id, name: created.name });
            setShowNewActivity(false);
          }}
        />
      )}

      {showNewAssessment && (
        <NewAssessmentModal
          patientId={patient.id}
          clinicId={profile?.clinicId ?? ''}
          createdBy={profile?.id ?? ''}
          onClose={() => setShowNewAssessment(false)}
          onCreated={created => {
            setAssessments(prev => [created, ...prev]);
            if (profile) logEvent(profile.id, profile.clinicId, 'Cadastrou avaliação', 'patient_assessment', created.id, { patientId: patient.id, type: created.assessmentType });
            setShowNewAssessment(false);
          }}
        />
      )}
    </div>
  );
}
