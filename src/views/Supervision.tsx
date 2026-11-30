/**
 * Arquivo: Supervision.tsx
 *
 * Objetivo:
 * Painel de supervisão: por aplicador(a), mostra pacientes, atendimentos
 * recentes e notas de supervisão; permite registrar uma nova supervisão.
 *
 * Responsabilidades:
 * - listar aplicadores(as) com seus pacientes (um(a) aplicador(a) autenticado(a) só
 *   enxerga a si mesmo aqui, por RLS de profiles);
 * - registrar supervisão, restrito a admin/supervisor (mesma regra do RLS
 *   de insert em supervisions).
 *
 * Links:
 * - ver src/services/supervisions.ts (listAplicadoresWithPatients/createSupervision)
 * - ver src/services/sessions.ts#listRecentSessionsForProfessional
 * - ver src/services/audit.ts (logEvent ao registrar)
 */

import { useEffect, useState } from 'react';
import type { Profile } from '../types';
import {
  createSupervision,
  listSupervisionsForProfessional,
  listAplicadoresWithPatients,
  type SupervisionRecord,
  type AplicadorWithPatients,
} from '../services/supervisions';
import { listRecentSessionsForProfessional, type RecentSessionSummary } from '../services/sessions';
import { logEvent } from '../services/audit';
import { formatFullDate, dateInputOf } from '../lib/format';
import { avatarColorFor } from '../lib/avatarColor';
import { ClockIcon, XIcon } from '../components/Icons';

interface SupervisionProps {
  profile: Profile | null;
}

const PATIENT_STATUS_LABEL: Record<string, string> = {
  ativo: 'Ativo',
  pausado: 'Pausado',
  inativo: 'Inativo',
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

interface NewSupervisionModalProps {
  aplicadorName: string;
  onClose: () => void;
  onCreated: () => void;
  create: (input: { occurredOn: string; notes: string; nextSupervisionOn: string }) => Promise<void>;
}

function NewSupervisionModal({ aplicadorName, onClose, onCreated, create }: NewSupervisionModalProps) {
  const [occurredOn, setOccurredOn] = useState(() => dateInputOf(new Date()));
  const [notes, setNotes] = useState('');
  const [nextSupervisionOn, setNextSupervisionOn] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await create({ occurredOn, notes, nextSupervisionOn });
      onCreated();
    } catch {
      setError('Não foi possível registrar a supervisão. Tente novamente.');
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
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Registrar supervisão — {aplicadorName}</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label htmlFor="supervision-data-da-supervisao" style={labelStyle}>Data da supervisão</label>
              <input id="supervision-data-da-supervisao" type="date" value={occurredOn} onChange={e => setOccurredOn(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="supervision-proxima-supervisao" style={labelStyle}>Próxima supervisão</label>
              <input id="supervision-proxima-supervisao" type="date" value={nextSupervisionOn} onChange={e => setNextSupervisionOn(e.target.value)} style={inputStyle} />
            </div>
          </div>
          <div>
            <label htmlFor="supervision-notas" style={labelStyle}>Notas</label>
            <textarea
              id="supervision-notas"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={4}
              placeholder="Pontos observados, orientações e encaminhamentos…"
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

export default function Supervision({ profile }: SupervisionProps) {
  const [aplicadores, setAplicadores] = useState<AplicadorWithPatients[]>([]);
  const [loadingAplicadores, setLoadingAplicadores] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState('');

  const [supervisions, setSupervisions] = useState<SupervisionRecord[]>([]);
  const [recentSessions, setRecentSessions] = useState<RecentSessionSummary[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [showNewSupervision, setShowNewSupervision] = useState(false);

  const canRegister = profile?.role === 'admin' || profile?.role === 'supervisor';

  useEffect(() => {
    listAplicadoresWithPatients()
      .then(list => {
        setAplicadores(list);
        setSelectedId(prev => prev || list[0]?.id || '');
      })
      .catch(() => setLoadError('Não foi possível carregar a equipe.'))
      .finally(() => setLoadingAplicadores(false));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    setLoadingDetail(true);
    Promise.all([listSupervisionsForProfessional(selectedId), listRecentSessionsForProfessional(selectedId)])
      .then(([sup, sessions]) => {
        setSupervisions(sup);
        setRecentSessions(sessions);
      })
      .catch(() => {
        setSupervisions([]);
        setRecentSessions([]);
      })
      .finally(() => setLoadingDetail(false));
  }, [selectedId]);

  const aplicador = aplicadores.find(t => t.id === selectedId);

  const refreshSupervisions = () => {
    if (!selectedId) return;
    listSupervisionsForProfessional(selectedId).then(setSupervisions).catch(() => {});
  };

  if (loadingAplicadores) {
    return (
      <div style={{ padding: '48px 32px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
        Carregando equipe…
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={{ padding: '48px 32px', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
        {loadError}
      </div>
    );
  }

  return (
    <div className="split-responsive" style={{ height: '100%', display: 'flex', overflow: 'hidden' }}>
      {/* Lista de aplicadores(as) */}
      <h1 className="sr-only">Supervisão</h1>
      <div
        className="split-aside"
        style={{
          width: 240,
          minWidth: 240,
          borderRight: '1px solid var(--border)',
          background: 'var(--surface)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '20px 18px 12px', borderBottom: '1px solid var(--border-light)' }}>
          <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)' }}>
            Equipe
          </div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {aplicadores.length === 0 ? (
            <div style={{ padding: '24px 18px', color: 'var(--muted)', fontSize: 13 }}>
              Nenhum(a) aplicador(a) cadastrado(a).
            </div>
          ) : (
            aplicadores.map(t => {
              const active = t.id === selectedId;
              const initials = t.fullName.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('');
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    width: '100%',
                    padding: '12px 18px',
                    background: active ? 'var(--primary-light)' : 'transparent',
                    border: 'none',
                    borderLeft: `2px solid ${active ? 'var(--primary)' : 'transparent'}`,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.background = 'var(--bg)'; }}
                  onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
                >
                  <div style={{
                    width: 32, height: 32, borderRadius: '50%',
                    background: active ? 'var(--primary)' : 'var(--bg)',
                    color: active ? 'white' : 'var(--muted)',
                    border: `1px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 11, fontWeight: 600, flexShrink: 0,
                  }}>
                    {initials}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: active ? 500 : 400, color: active ? 'var(--primary)' : 'var(--fg)' }}>
                      {t.fullName}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                      {t.patients.length} paciente{t.patients.length !== 1 ? 's' : ''}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Detail */}
      <div className="split-main" style={{ flex: 1, overflow: 'auto', padding: '28px 32px' }}>
        {!aplicador ? (
          <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
            Selecione um(a) aplicador(a) para ver os detalhes.
          </div>
        ) : (
          <>
            {/* Cabeçalho do(a) aplicador(a) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 500, fontFamily: "'Lora', serif", color: 'var(--fg)', margin: '0 0 4px' }}>
                  {aplicador.fullName}
                </h2>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Aplicador(a) ABA · Pacientes: {aplicador.patients.length > 0 ? aplicador.patients.map(p => p.name).join(', ') : 'Nenhum'}
                </div>
              </div>
              {canRegister && (
                <button
                  onClick={() => setShowNewSupervision(true)}
                  style={{
                    padding: '7px 14px', background: 'var(--primary)', color: 'white', border: 'none',
                    borderRadius: 5, fontSize: 13, fontWeight: 500, cursor: 'pointer',
                  }}
                >
                  Registrar supervisão
                </button>
              )}
            </div>

            <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
              {/* Left column */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {/* Supervision info */}
                <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '16px' }}>
                  <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 12 }}>
                    Supervisão
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
                      <span style={{ color: 'var(--muted)' }}>Última supervisão</span>
                      <span style={{ color: 'var(--fg)', fontWeight: 500 }}>
                        {supervisions[0] ? formatFullDate(supervisions[0].occurredOn) : 'Nenhuma'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
                      <span style={{ color: 'var(--muted)' }}>Próxima supervisão</span>
                      <span style={{ color: 'var(--fg)', fontWeight: 500 }}>
                        {supervisions[0]?.nextSupervisionOn ? formatFullDate(supervisions[0].nextSupervisionOn) : 'Não agendada'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5 }}>
                      <span style={{ color: 'var(--muted)' }}>Supervisões registradas</span>
                      <span style={{ color: 'var(--fg)', fontWeight: 500 }}>{supervisions.length}</span>
                    </div>
                  </div>
                </div>

                {/* Supervision notes */}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 10 }}>
                    Notas de supervisão
                  </div>
                  {loadingDetail ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>Carregando…</div>
                  ) : supervisions.length === 0 ? (
                    <div style={{
                      padding: '24px', background: 'var(--surface)', border: '1px dashed var(--border)',
                      borderRadius: 6, textAlign: 'center', color: 'var(--muted)', fontSize: 13,
                    }}>
                      Nenhuma nota de supervisão registrada ainda.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {supervisions.map(s => (
                        <div key={s.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 6, padding: '12px 14px' }}>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                            <ClockIcon size={11} /> {formatFullDate(s.occurredOn)} · {s.supervisorName}
                          </div>
                          {s.notes ? (
                            <div style={{ fontSize: 13.5, color: 'var(--fg)', lineHeight: 1.6, borderLeft: '2px solid var(--border)', paddingLeft: 10 }}>
                              {s.notes}
                            </div>
                          ) : (
                            <div style={{ fontSize: 13, color: 'var(--muted)', fontStyle: 'italic' }}>Sem notas registradas.</div>
                          )}
                          {s.nextSupervisionOn && (
                            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
                              Próxima: {formatFullDate(s.nextSupervisionOn)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right column */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {/* Recent sessions */}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 10 }}>
                    Atendimentos recentes
                  </div>
                  <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
                    {loadingDetail ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>Carregando…</div>
                    ) : recentSessions.length === 0 ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
                        Nenhum atendimento registrado ainda.
                      </div>
                    ) : (
                      recentSessions.map((s, i) => (
                        <div key={s.id} style={{
                          padding: '11px 14px',
                          borderBottom: i < recentSessions.length - 1 ? '1px solid var(--border-light)' : 'none',
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                            <span style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>{s.patientName}</span>
                            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{s.date}</span>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{s.programs}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Patients overview */}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 10 }}>
                    Pacientes acompanhados
                  </div>
                  {aplicador.patients.length === 0 ? (
                    <div style={{ padding: '24px', background: 'var(--surface)', border: '1px dashed var(--border)', borderRadius: 6, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
                      Nenhum paciente vinculado.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {aplicador.patients.map(p => (
                        <div key={p.id} style={{
                          display: 'flex', alignItems: 'center', gap: 10,
                          padding: '10px 14px', background: 'var(--surface)',
                          border: '1px solid var(--border)', borderRadius: 6,
                        }}>
                          <div style={{
                            width: 28, height: 28, borderRadius: '50%',
                            background: `${avatarColorFor(p.id)}1F`, color: avatarColorFor(p.id),
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 10, fontWeight: 600, flexShrink: 0,
                          }}>
                            {p.name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]?.toUpperCase()).join('')}
                          </div>
                          <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', flex: 1 }}>{p.name}</div>
                          <span style={{
                            fontSize: 11,
                            color: p.status === 'ativo' ? 'var(--green)' : p.status === 'pausado' ? 'var(--amber)' : 'var(--muted)',
                            background: p.status === 'ativo' ? 'var(--green-light)' : p.status === 'pausado' ? 'var(--amber-light)' : '#F3F3F3',
                            border: `1px solid ${p.status === 'ativo' ? '#C0E0CE' : p.status === 'pausado' ? '#F0DCBC' : 'var(--border)'}`,
                            padding: '1px 7px', borderRadius: 3,
                          }}>
                            {PATIENT_STATUS_LABEL[p.status]}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {showNewSupervision && aplicador && profile && (
        <NewSupervisionModal
          aplicadorName={aplicador.fullName}
          onClose={() => setShowNewSupervision(false)}
          onCreated={() => {
            refreshSupervisions();
            logEvent(profile.id, profile.clinicId, 'Registrou supervisão', 'supervision', null, { professionalId: aplicador.id });
            setShowNewSupervision(false);
          }}
          create={async ({ occurredOn, notes, nextSupervisionOn }) => {
            await createSupervision({
              clinicId: profile.clinicId,
              professionalId: aplicador.id,
              supervisorId: profile.id,
              occurredOn,
              notes,
              nextSupervisionOn,
            });
          }}
        />
      )}
    </div>
  );
}
