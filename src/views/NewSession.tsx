/**
 * Arquivo: NewSession.tsx
 *
 * Objetivo:
 * Fluxo em 4 passos para registrar um atendimento (identificação,
 * programas trabalhados, desempenho, conclusão).
 *
 * Responsabilidades:
 * - montar o registro de sessão + desempenho por objetivo e salvar;
 * - o profissional é sempre o usuário logado (profile.id), não campo livre;
 * - sem objetivo ativo o passo 2 não avança: avisa já no passo 1 e oferece
 *   "Criar objetivo" (NewObjectiveModal de Objectives.tsx) sem sair do
 *   registro, recarregando a lista ao criar;
 * - no passo 2, busca (nome/programa) e filtro por programa nos objetivos
 *   ativos, e "Novo objetivo" sempre à vista; o objetivo criado ali já
 *   entra selecionado se estiver ativo;
 * - comportamentos observados em cartões com pictograma + legenda.
 *
 * Links:
 * - ver src/services/sessions.ts#createSession (persistência)
 * - ver src/services/objectives.ts#listActiveObjectivesForPatient (passo 2)
 * - ver src/views/Objectives.tsx#NewObjectiveModal (criação a partir daqui)
 * - ver src/services/audit.ts (logEvent ao salvar)
 * - ver supabase/migrations/20260909100300_create_sessions.sql (nota
 *   "A VALIDAR" sobre a metodologia de coleta ABA usada aqui)
 */

import { useEffect, useState } from 'react';
import type { Patient, Objective, Profile } from '../types';
import { listPatients } from '../services/patients';
import { listActiveObjectivesForPatient, listObjectivesForPatient } from '../services/objectives';
import { NewObjectiveModal } from './Objectives';
import { createSession } from '../services/sessions';
import { logEvent } from '../services/audit';
import { dateInputOf, matchesSearch } from '../lib/format';
import {
  XIcon, CheckIcon, ArrowLeftIcon, ChevronRightIcon, AlertIcon, PlusIcon, SearchIcon,
  RepeatIcon, FrownIcon, PalmIcon, ImpactIcon, SelfAlertIcon, ExitIcon,
} from '../components/Icons';

interface NewSessionProps {
  onClose: () => void;
  patient: Patient | null;
  profile: Profile;
}

type Step = 1 | 2 | 3 | 4;

// Ícone por comportamento — apoio visual para reconhecimento rápido durante
// o registro (pedido da clínica); são pictogramas esquemáticos, não
// literais, o rótulo em texto continua sendo a fonte de verdade.
const BEHAVIORS: { label: string; Icon: (props: { size?: number }) => React.ReactElement }[] = [
  { label: 'Autoestimulação', Icon: RepeatIcon },
  { label: 'Choro / birra', Icon: FrownIcon },
  { label: 'Recusa / oposição', Icon: PalmIcon },
  { label: 'Agressividade física', Icon: ImpactIcon },
  { label: 'Autoagressão', Icon: SelfAlertIcon },
  { label: 'Fuga da tarefa', Icon: ExitIcon },
];

const HELP_LEVELS = ['Independente', 'Dica gestual', 'Dica física parcial', 'Dica física total', 'Modelação'];

function StepIndicator({ current, total }: { current: Step; total: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {Array.from({ length: total }, (_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: i + 1 < current ? 'var(--primary)' : i + 1 === current ? 'var(--primary)' : 'var(--border)',
              color: i + 1 <= current ? 'white' : 'var(--muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
              fontWeight: 600,
              transition: 'background 0.2s',
            }}
          >
            {i + 1 < current ? <CheckIcon size={11} /> : i + 1}
          </div>
          {i < total - 1 && (
            <div
              style={{
                width: 32,
                height: 1,
                background: i + 1 < current ? 'var(--primary)' : 'var(--border)',
                transition: 'background 0.2s',
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

interface NoActiveObjectivesNoticeProps {
  waitingCount: number;
  onCreate: () => void;
}

function NoActiveObjectivesNotice({ waitingCount, onCreate }: NoActiveObjectivesNoticeProps) {
  return (
    <div
      role="status"
      style={{
        display: 'flex', gap: 12, alignItems: 'flex-start', padding: '14px 16px',
        background: 'var(--amber-light)', border: '1px solid #F0DCAA', borderRadius: 7,
      }}
    >
      <span style={{ color: 'var(--amber)', marginTop: 1, flexShrink: 0 }}>
        <AlertIcon size={16} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', marginBottom: 4 }}>
          Este paciente não tem objetivos ativos
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--fg-2)', lineHeight: 1.55, marginBottom: 12 }}>
          Para registrar o atendimento é preciso ao menos um objetivo ativo
          (Introduzido, Em andamento ou Adquirido). Crie um objetivo agora — o
          registro continua de onde parou.
          {waitingCount > 0 && (
            <>
              {' '}Há {waitingCount} {waitingCount === 1 ? 'objetivo' : 'objetivos'} em espera
              para este paciente; você também pode ativá-{waitingCount === 1 ? 'lo' : 'los'} na aba Objetivos.
            </>
          )}
        </div>
        <button
          type="button"
          onClick={onCreate}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px',
            background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5,
            fontSize: 13, fontWeight: 500, cursor: 'pointer',
          }}
        >
          <PlusIcon size={13} />
          Criar objetivo
        </button>
      </div>
    </div>
  );
}

export default function NewSession({ onClose, patient: initialPatient, profile }: NewSessionProps) {
  const [step, setStep] = useState<Step>(1);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Step 1 state
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(true);
  const [selectedPatient, setSelectedPatient] = useState('');
  const [date, setDate] = useState(() => dateInputOf(new Date()));
  const [time, setTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [duration, setDuration] = useState('60');
  const [local, setLocal] = useState('Clínica');

  // Step 2 state
  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [loadingObjectives, setLoadingObjectives] = useState(false);
  const [selectedPrograms, setSelectedPrograms] = useState<string[]>([]);
  const [waitingObjectivesCount, setWaitingObjectivesCount] = useState(0);
  const [showNewObjective, setShowNewObjective] = useState(false);
  const [objectiveSearch, setObjectiveSearch] = useState('');
  const [programFilter, setProgramFilter] = useState('all');

  // Step 3 state
  const [scores, setScores] = useState<Record<string, number>>({});
  const [helpLevel, setHelpLevel] = useState<Record<string, string>>({});
  const [behaviors, setBehaviors] = useState<string[]>([]);
  const [observations, setObservations] = useState('');

  // Step 4 state
  const [intercurrences, setIntercurrences] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');

  useEffect(() => {
    listPatients()
      .then(list => {
        const active = list.filter(p => p.status === 'ativo');
        setPatients(active);
        const preselected = initialPatient && active.some(p => p.id === initialPatient.id) ? initialPatient.id : active[0]?.id ?? '';
        setSelectedPatient(preselected);
      })
      .finally(() => setLoadingPatients(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // selectIds: objetivos recém-criados que devem entrar já marcados — só os
  // que voltarem como ativos (o modal permite criar "em espera", e um id
  // fora da lista viraria um desempenho sem cartão no passo 3).
  const loadObjectives = (patientId: string, selectIds: string[] = []) => {
    setLoadingObjectives(true);
    setWaitingObjectivesCount(0);
    listActiveObjectivesForPatient(patientId)
      .then(async active => {
        setObjectives(active);
        const toSelect = selectIds.filter(id => active.some(o => o.id === id));
        if (toSelect.length > 0) {
          setSelectedPrograms(prev => [...prev, ...toSelect.filter(id => !prev.includes(id))]);
        }
        // Só quando não há ativos: conta os "em espera" para o aviso sugerir
        // ativá-los em vez de criar um objetivo duplicado.
        if (active.length === 0) {
          const all = await listObjectivesForPatient(patientId);
          setWaitingObjectivesCount(all.length);
        }
      })
      .catch(() => setObjectives([]))
      .finally(() => setLoadingObjectives(false));
  };

  useEffect(() => {
    if (!selectedPatient) {
      setObjectives([]);
      return;
    }
    setSelectedPrograms([]);
    setObjectiveSearch('');
    setProgramFilter('all');
    loadObjectives(selectedPatient);
  }, [selectedPatient]);

  const toggleProgram = (id: string) => {
    setSelectedPrograms(prev =>
      prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]
    );
  };

  const toggleBehavior = (b: string) => {
    setBehaviors(prev => prev.includes(b) ? prev.filter(x => x !== b) : [...prev, b]);
  };

  const handleSave = async () => {
    if (!observations.trim()) {
      setSaveError('Preencha as observações da sessão antes de salvar.');
      setStep(3);
      return;
    }
    setSaveError('');
    setSaving(true);
    try {
      const sessionId = await createSession({
        clinicId: profile.clinicId,
        patientId: selectedPatient,
        professionalId: profile.id,
        startedAt: new Date(`${date}T${time}`).toISOString(),
        durationMinutes: Number(duration),
        location: local,
        behaviors,
        observations: observations.trim(),
        intercurrences,
        generalNotes,
        performances: selectedPrograms.map(id => ({
          objectiveId: id,
          score: scores[id] ?? 5,
          helpLevel: helpLevel[id] ?? 'Independente',
        })),
      });
      logEvent(profile.id, profile.clinicId, 'Registrou atendimento', 'session', sessionId, { patientId: selectedPatient });
      setSaved(true);
    } catch {
      setSaveError('Não foi possível salvar o registro. Tente novamente.');
    } finally {
      setSaving(false);
    }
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

  // Passado o passo 1 o profissional já digitou dados clínicos reais
  // (observações, desempenho por programa) — fechar sem confirmar
  // descartaria esse registro silenciosamente.
  const handleRequestClose = () => {
    if (step > 1 && !window.confirm('Sair sem salvar? As informações preenchidas neste registro serão perdidas.')) {
      return;
    }
    onClose();
  };

  const programOptions = [...new Set(objectives.map(o => o.program).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const visibleObjectives = objectives.filter(o =>
    (programFilter === 'all' || o.program === programFilter) && matchesSearch(objectiveSearch, o.name, o.program)
  );
  const hiddenSelectedCount = selectedPrograms.filter(id => !visibleObjectives.some(o => o.id === id)).length;
  const hasObjectiveFilter = objectiveSearch.trim() !== '' || programFilter !== 'all';

  const stepLabels = ['Identificação', 'Programas', 'Desempenho', 'Conclusão'];
  const currentPatient = patients.find(p => p.id === selectedPatient);
  const blockedToContinue =
    (step === 1 && !selectedPatient) ||
    (step === 2 && selectedPrograms.length === 0) ||
    (step === 3 && !observations.trim());

  if (saved) {
    return (
      <div
        style={{
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg)',
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: 360 }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: 'var(--green-light)',
              border: '1px solid #C0E0CE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 20px',
              color: 'var(--green)',
            }}
          >
            <CheckIcon size={22} />
          </div>
          <div
            style={{
              fontFamily: "'Lora', serif",
              fontSize: 18,
              fontWeight: 500,
              color: 'var(--fg)',
              marginBottom: 8,
            }}
          >
            Registro salvo
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--muted)', marginBottom: 28, lineHeight: 1.6 }}>
            O atendimento de{' '}
            <strong style={{ color: 'var(--fg)' }}>{currentPatient?.name}</strong>{' '}
            foi registrado com sucesso.
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button
              onClick={onClose}
              style={{
                padding: '9px 18px',
                background: 'var(--primary)',
                color: 'white',
                border: 'none',
                borderRadius: 5,
                fontSize: 13.5,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Voltar ao início
            </button>
            <button
              onClick={() => { setSaved(false); setStep(1); }}
              style={{
                padding: '9px 18px',
                background: 'none',
                color: 'var(--fg-2)',
                border: '1px solid var(--border)',
                borderRadius: 5,
                fontSize: 13.5,
                cursor: 'pointer',
              }}
            >
              Novo registro
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Header */}
      <div
        style={{
          padding: '18px 32px',
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexShrink: 0,
        }}
      >
        <div>
          <div style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)', marginBottom: 6 }}>
            Registrar atendimento
          </div>
          <StepIndicator current={step} total={4} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{stepLabels[step - 1]}</div>
          <button
            onClick={handleRequestClose}
            aria-label="Fechar"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--muted)',
              cursor: 'pointer',
              padding: 4,
            }}
          >
            <XIcon size={18} />
          </button>
        </div>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'auto', padding: '32px' }}>
        <div style={{ maxWidth: 600, margin: '0 auto' }}>

          {/* Step 1: Identificação */}
          {step === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 500,
                  color: 'var(--fg)',
                  borderBottom: '1px solid var(--border-light)',
                  paddingBottom: 12,
                  marginBottom: 4,
                }}
              >
                Dados do atendimento
              </div>

              <div>
                <label htmlFor="newsession-paciente" style={labelStyle}>Paciente</label>
                {loadingPatients ? (
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>Carregando pacientes…</div>
                ) : patients.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>Nenhum paciente ativo disponível.</div>
                ) : (
                  <select
                    id="newsession-paciente"
                    value={selectedPatient}
                    onChange={e => setSelectedPatient(e.target.value)}
                    style={{ ...inputStyle, appearance: 'none' }}
                    onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                    onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                  >
                    {patients.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                )}
              </div>

              {selectedPatient && !loadingObjectives && objectives.length === 0 && (
                <NoActiveObjectivesNotice waitingCount={waitingObjectivesCount} onCreate={() => setShowNewObjective(true)} />
              )}

              <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label htmlFor="newsession-data" style={labelStyle}>Data</label>
                  <input
                    id="newsession-data"
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    style={inputStyle}
                    onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                    onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                  />
                </div>
                <div>
                  <label htmlFor="newsession-horario" style={labelStyle}>Horário</label>
                  <input
                    id="newsession-horario"
                    type="time"
                    value={time}
                    onChange={e => setTime(e.target.value)}
                    style={inputStyle}
                    onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                    onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                  />
                </div>
              </div>

              <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label htmlFor="newsession-duracao-minutos" style={labelStyle}>Duração (minutos)</label>
                  <select
                    id="newsession-duracao-minutos"
                    value={duration}
                    onChange={e => setDuration(e.target.value)}
                    style={{ ...inputStyle, appearance: 'none' }}
                    onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                    onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                  >
                    {['30', '45', '60', '90', '120'].map(d => (
                      <option key={d} value={d}>{d} min</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="newsession-local" style={labelStyle}>Local</label>
                  <select
                    id="newsession-local"
                    value={local}
                    onChange={e => setLocal(e.target.value)}
                    style={{ ...inputStyle, appearance: 'none' }}
                    onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                    onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                  >
                    {['Clínica', 'Domicílio', 'Escola', 'Remoto'].map(l => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div style={labelStyle}>Aplicador(a) responsável</div>
                <div style={{ ...inputStyle, background: 'var(--surface)', color: 'var(--fg-2)' }}>
                  {profile.fullName}
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Programas */}
          {step === 2 && (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                  borderBottom: '1px solid var(--border-light)',
                  paddingBottom: 12,
                  marginBottom: 16,
                }}
              >
                <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>
                  Selecione os programas trabalhados
                </div>
                {!loadingObjectives && objectives.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowNewObjective(true)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px',
                      background: 'var(--surface)', color: 'var(--primary)', border: '1px solid var(--border)',
                      borderRadius: 5, fontSize: 12.5, fontWeight: 500, cursor: 'pointer',
                    }}
                  >
                    <PlusIcon size={12} />
                    Novo objetivo
                  </button>
                )}
              </div>
              {loadingObjectives ? (
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>Carregando objetivos…</div>
              ) : objectives.length === 0 ? (
                <NoActiveObjectivesNotice waitingCount={waitingObjectivesCount} onCreate={() => setShowNewObjective(true)} />
              ) : (
                <>
                <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: programOptions.length > 1 ? '1fr 200px' : '1fr', gap: 8, marginBottom: 12 }}>
                  <div style={{ position: 'relative' }}>
                    <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', display: 'flex', pointerEvents: 'none' }}>
                      <SearchIcon size={14} />
                    </span>
                    <input
                      type="search"
                      aria-label="Buscar objetivo ou programa"
                      value={objectiveSearch}
                      onChange={e => setObjectiveSearch(e.target.value)}
                      placeholder="Buscar objetivo ou programa…"
                      style={{ ...inputStyle, paddingLeft: 32 }}
                      onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                      onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                    />
                  </div>
                  {programOptions.length > 1 && (
                    <select
                      aria-label="Filtrar por programa"
                      value={programFilter}
                      onChange={e => setProgramFilter(e.target.value)}
                      style={{ ...inputStyle, fontSize: 13 }}
                      onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                      onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                    >
                      <option value="all">Todos os programas</option>
                      {programOptions.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  )}
                </div>
                {visibleObjectives.length === 0 ? (
                  <div style={{ padding: '24px 16px', textAlign: 'center', fontSize: 13, color: 'var(--muted)', background: 'var(--surface)', border: '1px dashed var(--border)', borderRadius: 6 }}>
                    Nenhum objetivo ativo encontrado com esta busca.
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => { setObjectiveSearch(''); setProgramFilter('all'); }}
                        style={{ padding: '6px 12px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 12.5, color: 'var(--fg-2)', cursor: 'pointer' }}
                      >
                        Limpar busca
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowNewObjective(true)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: 'var(--primary)', border: 'none', borderRadius: 5, fontSize: 12.5, fontWeight: 500, color: 'white', cursor: 'pointer' }}
                      >
                        <PlusIcon size={12} />
                        Criar objetivo
                      </button>
                    </div>
                  </div>
                ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {visibleObjectives.map(prog => {
                    const selected = selectedPrograms.includes(prog.id);
                    return (
                      <label
                        key={prog.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: '12px 14px',
                          background: selected ? 'var(--primary-light)' : 'var(--surface)',
                          border: `1px solid ${selected ? '#C6DDD8' : 'var(--border)'}`,
                          borderRadius: 6,
                          cursor: 'pointer',
                          transition: 'background 0.1s, border-color 0.1s',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleProgram(prog.id)}
                          style={{ display: 'none' }}
                        />
                        <div
                          style={{
                            width: 18,
                            height: 18,
                            border: `1.5px solid ${selected ? 'var(--primary)' : 'var(--border)'}`,
                            borderRadius: 3,
                            background: selected ? 'var(--primary)' : 'transparent',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                            transition: 'background 0.1s, border-color 0.1s',
                          }}
                        >
                          {selected && <CheckIcon size={11} />}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>
                            {prog.name}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{prog.program}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
                )}
                </>
              )}
              <div style={{ marginTop: 12, fontSize: 12, color: 'var(--muted)' }}>
                {selectedPrograms.length} programa{selectedPrograms.length !== 1 ? 's' : ''} selecionado{selectedPrograms.length !== 1 ? 's' : ''}
                {hasObjectiveFilter && hiddenSelectedCount > 0 && ` (${hiddenSelectedCount} fora desta busca)`}
                {hasObjectiveFilter && ` · mostrando ${visibleObjectives.length} de ${objectives.length}`}
              </div>
            </div>
          )}

          {/* Step 3: Desempenho */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {selectedPrograms.map(pid => {
                const prog = objectives.find(p => p.id === pid);
                if (!prog) return null;
                const score = scores[pid] ?? 5;
                return (
                  <div
                    key={pid}
                    style={{
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 7,
                      padding: '16px',
                    }}
                  >
                    <div style={{ fontWeight: 500, color: 'var(--fg)', marginBottom: 2 }}>
                      {prog.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 14 }}>
                      {prog.program}
                    </div>

                    <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <label htmlFor={`session-score-${pid}`} style={labelStyle}>Acertos (de 10 tentativas)</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <input
                            id={`session-score-${pid}`}
                            type="range"
                            min={0}
                            max={10}
                            value={score}
                            onChange={e => setScores(prev => ({ ...prev, [pid]: Number(e.target.value) }))}
                            style={{ flex: 1, accentColor: 'var(--primary)' }}
                          />
                          <span
                            style={{
                              minWidth: 28,
                              textAlign: 'center',
                              fontWeight: 600,
                              fontSize: 15,
                              color: 'var(--fg)',
                            }}
                          >
                            {score}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                          {score * 10}% de acertos
                        </div>
                      </div>

                      <div>
                        <label htmlFor={`session-help-${pid}`} style={labelStyle}>Nível de ajuda</label>
                        <select
                          id={`session-help-${pid}`}
                          value={helpLevel[pid] ?? 'Independente'}
                          onChange={e =>
                            setHelpLevel(prev => ({ ...prev, [pid]: e.target.value }))
                          }
                          style={{ ...inputStyle, fontSize: 13 }}
                          onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                          onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                        >
                          {HELP_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}

              <div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 500,
                    color: 'var(--fg)',
                    marginBottom: 10,
                  }}
                >
                  Comportamentos observados
                </div>
                <div className="grid-responsive-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  {BEHAVIORS.map(({ label, Icon }) => {
                    const active = behaviors.includes(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleBehavior(label)}
                        style={{
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 10,
                          padding: '16px 10px 12px',
                          background: active ? 'var(--amber-light)' : 'var(--surface)',
                          border: `1.5px solid ${active ? 'var(--amber)' : 'var(--border)'}`,
                          borderRadius: 8,
                          cursor: 'pointer',
                          transition: 'background 0.1s, border-color 0.1s',
                        }}
                      >
                        {active && (
                          <span
                            aria-hidden="true"
                            style={{
                              position: 'absolute', top: 6, right: 6, width: 18, height: 18, borderRadius: '50%',
                              background: 'var(--amber)', color: 'white',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                            }}
                          >
                            <CheckIcon size={11} />
                          </span>
                        )}
                        <span
                          aria-hidden="true"
                          style={{
                            width: 52, height: 52, borderRadius: '50%',
                            background: active ? 'var(--surface)' : 'var(--bg)',
                            color: active ? 'var(--amber)' : 'var(--fg-2)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}
                        >
                          <Icon size={28} />
                        </span>
                        <span
                          style={{
                            fontSize: 12.5,
                            lineHeight: 1.3,
                            textAlign: 'center',
                            color: 'var(--fg)',
                            fontWeight: active ? 600 : 500,
                          }}
                        >
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="newsession-observacoes-da-sessao-obrigatori" style={labelStyle}>Observações da sessão (obrigatório)</label>
                <textarea
                  id="newsession-observacoes-da-sessao-obrigatori"
                  value={observations}
                  onChange={e => setObservations(e.target.value)}
                  placeholder="Descreva aspectos relevantes observados durante a sessão…"
                  rows={4}
                  style={{
                    ...inputStyle,
                    resize: 'vertical',
                    lineHeight: 1.6,
                  }}
                  onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                  onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                />
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
                  É o registro clínico do atendimento — obrigatório para salvar.
                </div>
              </div>
            </div>
          )}

          {/* Step 4: Conclusão */}
          {step === 4 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border-light)',
                  borderRadius: 6,
                  padding: '14px 16px',
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 500, color: 'var(--fg)', marginBottom: 8 }}>Resumo do atendimento</div>
                <div style={{ color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div>
                    <strong style={{ color: 'var(--fg-2)' }}>Paciente:</strong>{' '}
                    {currentPatient?.name}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--fg-2)' }}>Data:</strong> {date} às {time}
                  </div>
                  <div>
                    <strong style={{ color: 'var(--fg-2)' }}>Duração:</strong> {duration} min
                  </div>
                  <div>
                    <strong style={{ color: 'var(--fg-2)' }}>Programas:</strong>{' '}
                    {selectedPrograms.map(id => objectives.find(p => p.id === id)?.name).filter(Boolean).join(', ')}
                  </div>
                  {behaviors.length > 0 && (
                    <div>
                      <strong style={{ color: 'var(--amber)' }}>Comportamentos:</strong>{' '}
                      {behaviors.join(', ')}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="newsession-intercorrencias" style={labelStyle}>Intercorrências</label>
                <textarea
                  id="newsession-intercorrencias"
                  value={intercurrences}
                  onChange={e => setIntercurrences(e.target.value)}
                  placeholder="Registre qualquer intercorrência significativa durante o atendimento…"
                  rows={3}
                  style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
                  onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                  onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                />
              </div>

              <div>
                <label htmlFor="newsession-observacoes-gerais" style={labelStyle}>Observações gerais</label>
                <textarea
                  id="newsession-observacoes-gerais"
                  value={generalNotes}
                  onChange={e => setGeneralNotes(e.target.value)}
                  placeholder="Observações adicionais para o prontuário…"
                  rows={3}
                  style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.6 }}
                  onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
                  onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
                />
              </div>

              {saveError && (
                <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
                  {saveError}
                </div>
              )}

              <div
                style={{
                  padding: '10px 14px',
                  background: 'var(--primary-light)',
                  border: '1px solid #C6DDD8',
                  borderRadius: 5,
                  fontSize: 12.5,
                  color: 'var(--primary)',
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-start',
                }}
              >
                <CheckIcon size={14} />
                <span>
                  Ao salvar, este registro ficará vinculado ao prontuário do paciente e será
                  registrado com o seu nome e data/hora atual.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer nav — fab-safe: folga à direita para o botão flutuante de
          acessibilidade não cobrir "Continuar"/"Salvar registro". */}
      <div
        className="fab-safe"
        style={{
          padding: '16px 32px',
          background: 'var(--surface)',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexShrink: 0,
        }}
      >
        <button
          onClick={() => step > 1 ? setStep((step - 1) as Step) : onClose()}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '8px 14px',
            background: 'none',
            border: '1px solid var(--border)',
            borderRadius: 5,
            fontSize: 13.5,
            color: 'var(--fg-2)',
            cursor: 'pointer',
          }}
        >
          <ArrowLeftIcon size={13} />
          {step === 1 ? 'Cancelar' : 'Voltar'}
        </button>

        <div className="step-count" style={{ fontSize: 12, color: 'var(--muted)' }}>
          Passo {step} de 4
        </div>

        {step < 4 ? (
          <button
            onClick={() => setStep((step + 1) as Step)}
            disabled={blockedToContinue}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 18px',
              background: blockedToContinue ? 'var(--border)' : 'var(--primary)',
              color: blockedToContinue ? 'var(--muted)' : 'white',
              border: 'none',
              borderRadius: 5,
              fontSize: 13.5,
              fontWeight: 500,
              cursor: blockedToContinue ? 'not-allowed' : 'pointer',
            }}
          >
            Continuar
            <ChevronRightIcon size={14} />
          </button>
        ) : (
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 20px',
              background: 'var(--primary)',
              color: 'white',
              border: 'none',
              borderRadius: 5,
              fontSize: 13.5,
              fontWeight: 500,
              cursor: saving ? 'not-allowed' : 'pointer',
              opacity: saving ? 0.7 : 1,
            }}
          >
            <CheckIcon size={14} />
            {saving ? 'Salvando…' : 'Salvar registro'}
          </button>
        )}
      </div>

      {showNewObjective && currentPatient && (
        <NewObjectiveModal
          patients={[currentPatient]}
          initialStatus="introduzido"
          onClose={() => setShowNewObjective(false)}
          onCreated={created => {
            for (const objective of created) {
              logEvent(profile.id, profile.clinicId, 'Cadastrou objetivo', 'objective', objective.id, { patientId: objective.patientId, name: objective.name });
            }
            setShowNewObjective(false);
            loadObjectives(currentPatient.id, created.map(o => o.id));
          }}
        />
      )}
    </div>
  );
}
