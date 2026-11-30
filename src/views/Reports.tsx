/**
 * Arquivo: Reports.tsx
 *
 * Objetivo:
 * Gerar, salvar e baixar (PDF real, gerado pelo próprio app) relatórios de
 * evolução a partir de atendimentos/objetivos reais de um paciente num
 * período.
 *
 * Responsabilidades:
 * - calcular estatísticas do período (atendimentos, horas, objetivos);
 * - desenhar o gráfico combinado (evolução de todos os objetivos no mesmo
 *   eixo de tempo) na pré-visualização em tela e no PDF;
 * - salvar o relatório (campo "analysis", obrigatório) em reports;
 * - baixar o PDF via src/lib/reportPdf.ts — não depende mais da caixa de
 *   diálogo de impressão do navegador (window.print()).
 *
 * Links:
 * - ver src/services/reports.ts (buildReportData/saveReport e a nota sobre
 *   não inventar métrica de "adquiridos no período")
 * - ver src/lib/reportChart.ts (drawCombinedChart, usado na pré-visualização)
 * - ver src/lib/reportPdf.ts (generateReportPdf — import() dinâmico só ao
 *   clicar em "Baixar PDF", para não incluir jsPDF+html2canvas no bundle
 *   principal; ver nota de bundle no cabeçalho daquele arquivo)
 * - ver src/services/clinics.ts (nome da clínica usado no cabeçalho do PDF)
 * - ver src/services/audit.ts (logEvent ao salvar/baixar)
 */

import { useEffect, useRef, useState } from 'react';
import type { Patient, Profile } from '../types';
import { listPatients } from '../services/patients';
import { buildReportData, saveReport, type ReportData } from '../services/reports';
import { getMyClinic } from '../services/clinics';
import { logEvent } from '../services/audit';
import { formatFullDate, dateInputOf } from '../lib/format';
import { CHART_COLORS, drawCombinedChart } from '../lib/reportChart';
import { FileTextIcon, CheckIcon, DownloadIcon } from '../components/Icons';

interface ReportsProps {
  profile: Profile | null;
}

const PERIODS = ['Últimos 30 dias', 'Últimos 60 dias', 'Últimos 90 dias', 'Personalizado'];

const ROLE_LABELS: Record<Profile['role'], string> = {
  admin: 'Administrador',
  supervisor: 'Supervisora',
  aplicador: 'Aplicador(a)',
};

const STATUS_CFG = {
  'em-andamento': { label: 'Em andamento', color: 'var(--teal)' },
  adquirido: { label: 'Adquirido', color: 'var(--green)' },
  introduzido: { label: 'Introduzido', color: 'var(--amber)' },
  'em-espera': { label: 'Em espera', color: 'var(--muted)' },
};

function today(): string {
  return dateInputOf(new Date());
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dateInputOf(d);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return dateInputOf(d);
}

function ProgressBar({ value, target }: { value: number; target: number }) {
  const pct = Math.min((value / target) * 100, 100);
  const color = value >= target ? 'var(--green)' : value >= target * 0.6 ? 'var(--primary)' : 'var(--amber)';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ flex: 1, height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.4s' }} />
      </div>
      <span style={{ fontSize: 12.5, color: 'var(--muted)', minWidth: 36 }}>{value}%</span>
    </div>
  );
}

function Sparkline({ scores, color = 'var(--primary)' }: { scores: number[]; color?: string }) {
  const w = 80, h = 24, max = 100;

  if (scores.length === 0) {
    return <span style={{ fontSize: 12, color: 'var(--muted)' }}>—</span>;
  }

  if (scores.length === 1) {
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <circle cx={w / 2} cy={h - (scores[0] / max) * h} r="2" fill={color} />
      </svg>
    );
  }

  const pts = scores.map((s, i) => ({ x: (i / (scores.length - 1)) * w, y: h - (s / max) * h }));
  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {pts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="2" fill={color} fillOpacity={i === pts.length - 1 ? 1 : 0.3} />)}
    </svg>
  );
}

export default function Reports({ profile }: ReportsProps) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(true);
  const [selectedPatient, setSelectedPatient] = useState('');
  const [periodOption, setPeriodOption] = useState(PERIODS[0]);
  const [customStart, setCustomStart] = useState(() => daysAgo(30));
  const [customEnd, setCustomEnd] = useState(() => today());
  const [clinicName, setClinicName] = useState('L.U.M.E.');

  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [reportPeriod, setReportPeriod] = useState<{ start: string; end: string } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState('');

  const [analysis, setAnalysis] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  const chartCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    listPatients()
      .then(list => {
        setPatients(list);
        setSelectedPatient(prev => prev || list[0]?.id || '');
      })
      .finally(() => setLoadingPatients(false));
    if (profile) {
      getMyClinic(profile.clinicId)
        .then(c => { const name = c.tradeName || c.legalName; if (name) setClinicName(name); })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patient = patients.find(p => p.id === selectedPatient);

  const chartSeries = (reportData?.objectives ?? [])
    .map((o, i) => ({ name: o.name, color: CHART_COLORS[i % CHART_COLORS.length], points: o.scorePoints }))
    .filter(s => s.points.length > 0);

  useEffect(() => {
    if (!reportData || !reportPeriod || !chartCanvasRef.current) return;
    drawCombinedChart(chartCanvasRef.current, chartSeries, reportPeriod.start, addDays(reportPeriod.end, 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportData, reportPeriod]);

  const resolvePeriod = (): { start: string; end: string } | null => {
    if (periodOption === 'Personalizado') {
      if (!customStart || !customEnd || customStart > customEnd) return null;
      return { start: customStart, end: customEnd };
    }
    const days = periodOption === 'Últimos 30 dias' ? 30 : periodOption === 'Últimos 60 dias' ? 60 : 90;
    return { start: daysAgo(days), end: today() };
  };

  const handleGenerate = async () => {
    const period = resolvePeriod();
    if (!selectedPatient || !period) {
      setGenerateError('Selecione um paciente e um período válido.');
      return;
    }
    setGenerateError('');
    setGenerating(true);
    setSaved(false);
    setSaveError('');
    setAnalysis('');
    try {
      const data = await buildReportData(selectedPatient, period.start, addDays(period.end, 1));
      setReportData(data);
      setReportPeriod(period);
    } catch {
      setGenerateError('Não foi possível gerar o relatório. Tente novamente.');
      setReportData(null);
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!reportData || !reportPeriod || !profile) return;
    if (!analysis.trim()) {
      setSaveError('Preencha a análise profissional antes de salvar.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await saveReport({
        clinicId: profile.clinicId,
        patientId: selectedPatient,
        periodStart: reportPeriod.start,
        periodEnd: reportPeriod.end,
        analysis: analysis.trim(),
        generatedBy: profile.id,
      });
      logEvent(profile.id, profile.clinicId, 'Salvou relatório', 'report', null, { patientId: selectedPatient, periodStart: reportPeriod.start, periodEnd: reportPeriod.end });
      setSaved(true);
    } catch {
      setSaveError('Não foi possível salvar o relatório. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 820, margin: '0 auto', padding: '36px 32px' }}>
      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 20, fontWeight: 500, fontFamily: "'Lora', serif", color: 'var(--fg)', margin: '0 0 4px' }}>
          Relatórios
        </h1>
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>
          Relatório de evolução baseado nos atendimentos registrados.
        </div>
      </div>

      {/* Config */}
      <div className="no-print" style={{
        background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7,
        padding: '20px', marginBottom: 28,
      }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--fg)', marginBottom: 16 }}>
          Configurar relatório
        </div>
        <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: periodOption === 'Personalizado' ? '1fr 1fr 1fr' : '1fr 1fr', gap: 16, marginBottom: 16 }}>
          <div>
            <label htmlFor="reports-paciente" style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>
              Paciente
            </label>
            {loadingPatients ? (
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>Carregando…</div>
            ) : (
              <select
                id="reports-paciente"
                value={selectedPatient}
                onChange={e => { setSelectedPatient(e.target.value); setReportData(null); }}
                style={{
                  width: '100%', padding: '9px 12px', border: '1px solid var(--border)',
                  borderRadius: 5, fontSize: 13.5, color: 'var(--fg)', background: 'var(--bg)', outline: 'none',
                }}
              >
                {patients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
          </div>
          <div>
            <label htmlFor="reports-periodo" style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>
              Período
            </label>
            <select
              id="reports-periodo"
              value={periodOption}
              onChange={e => { setPeriodOption(e.target.value); setReportData(null); }}
              style={{
                width: '100%', padding: '9px 12px', border: '1px solid var(--border)',
                borderRadius: 5, fontSize: 13.5, color: 'var(--fg)', background: 'var(--bg)', outline: 'none',
              }}
            >
              {PERIODS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          {periodOption === 'Personalizado' && (
            <div className="grid-responsive" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label htmlFor="reports-de" style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>De</label>
                <input
                  id="reports-de"
                  type="date"
                  value={customStart}
                  onChange={e => { setCustomStart(e.target.value); setReportData(null); }}
                  style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13.5, color: 'var(--fg)', background: 'var(--bg)', outline: 'none' }}
                />
              </div>
              <div>
                <label htmlFor="reports-ate" style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>Até</label>
                <input
                  id="reports-ate"
                  type="date"
                  value={customEnd}
                  onChange={e => { setCustomEnd(e.target.value); setReportData(null); }}
                  style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13.5, color: 'var(--fg)', background: 'var(--bg)', outline: 'none' }}
                />
              </div>
            </div>
          )}
        </div>

        {generateError && (
          <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px', marginBottom: 14 }}>
            {generateError}
          </div>
        )}

        <button
          onClick={handleGenerate}
          disabled={generating || loadingPatients}
          style={{
            padding: '9px 18px', background: 'var(--primary)', color: 'white',
            border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500,
            cursor: generating ? 'not-allowed' : 'pointer', opacity: generating ? 0.7 : 1,
            display: 'flex', alignItems: 'center', gap: 6,
          }}
        >
          <FileTextIcon size={14} />
          {generating ? 'Gerando…' : 'Gerar relatório'}
        </button>
      </div>

      {!reportData || !reportPeriod ? (
        <div className="no-print" style={{
          padding: '64px 20px', background: 'var(--surface)', border: '1px dashed var(--border)',
          borderRadius: 7, textAlign: 'center',
        }}>
          <div style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 4 }}>
            Selecione um paciente e período para gerar o relatório.
          </div>
          <div style={{ color: 'var(--muted)', fontSize: 12.5 }}>
            O relatório é gerado a partir dos atendimentos registrados no sistema.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Report header */}
          <div style={{
            background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '20px',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <div>
                <div style={{ fontFamily: "'Lora', serif", fontSize: 16, fontWeight: 500, color: 'var(--fg)', marginBottom: 4 }}>
                  Relatório de Evolução — {patient?.name}
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  {formatFullDate(reportPeriod.start)} a {formatFullDate(reportPeriod.end)} · Gerado em {formatFullDate(today())}
                  {profile && ` · ${profile.fullName} (${ROLE_LABELS[profile.role]})`}
                </div>
              </div>
              <button
                disabled={!analysis.trim() || downloadingPdf}
                title={!analysis.trim() ? 'Preencha a análise profissional antes de baixar o PDF.' : undefined}
                onClick={async () => {
                  if (!reportPeriod || !reportData || !profile || !analysis.trim()) return;
                  setDownloadingPdf(true);
                  setPdfError('');
                  try {
                    const { generateReportPdf } = await import('../lib/reportPdf');
                    generateReportPdf({
                      clinicName,
                      patientName: patient?.name ?? '—',
                      periodStart: reportPeriod.start,
                      periodEnd: reportPeriod.end,
                      periodEndExclusive: addDays(reportPeriod.end, 1),
                      generatedByName: profile.fullName,
                      generatedByRole: ROLE_LABELS[profile.role],
                      generatedAt: today(),
                      data: reportData,
                      analysis: analysis.trim(),
                    });
                    logEvent(profile.id, profile.clinicId, 'Baixou relatório (PDF)', 'report', null, { patientId: selectedPatient });
                  } catch (err) {
                    console.error('Falha ao gerar PDF do relatório:', err);
                    setPdfError('Não foi possível gerar o PDF. Tente novamente.');
                  } finally {
                    setDownloadingPdf(false);
                  }
                }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  padding: '6px 14px', background: 'none', border: '1px solid var(--border)',
                  borderRadius: 4, fontSize: 12.5, color: analysis.trim() ? 'var(--fg-2)' : 'var(--muted)',
                  cursor: analysis.trim() && !downloadingPdf ? 'pointer' : 'not-allowed', opacity: analysis.trim() ? 1 : 0.6,
                }}
              >
                <DownloadIcon size={13} />
                {downloadingPdf ? 'Preparando…' : 'Baixar PDF'}
              </button>
            </div>
            {pdfError && (
              <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px', marginBottom: 12 }}>
                {pdfError}
              </div>
            )}
            <div className="grid-responsive-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
              {[
                { label: 'Atendimentos', value: String(reportData.sessionsCount) },
                { label: 'Horas totais', value: `${(reportData.totalMinutes / 60).toFixed(1)}h` },
                { label: 'Objetivos ativos', value: String(reportData.activeObjectivesCount) },
                { label: 'Objetivos adquiridos', value: String(reportData.acquiredObjectivesCount) },
              ].map(item => (
                <div key={item.label} style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 20, fontWeight: 600, color: 'var(--fg)', marginBottom: 2 }}>{item.value}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{item.label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Combined chart — evolução geral de todos os objetivos no período */}
          {chartSeries.length > 0 && (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '18px' }}>
              <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', marginBottom: 2 }}>
                Evolução geral — todos os objetivos
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 14 }}>
                Une, num único gráfico, o desempenho de cada objetivo trabalhado no período.
              </div>
              <canvas
                ref={chartCanvasRef}
                width={1000}
                height={380}
                style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 5 }}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginTop: 12 }}>
                {chartSeries.map(s => (
                  <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--fg-2)' }}>
                    <span style={{ width: 9, height: 9, borderRadius: 2, background: s.color, flexShrink: 0 }} />
                    {s.name}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Objectives section */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-light)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>Evolução por objetivo</div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                Registros de desempenho dentro do período selecionado.
              </div>
            </div>
            {reportData.objectives.length === 0 ? (
              <div style={{ padding: '32px 18px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                Nenhum objetivo cadastrado para este paciente.
              </div>
            ) : (
              reportData.objectives.map((obj, i, arr) => {
                const cfg = STATUS_CFG[obj.status];
                const hasScores = obj.scoresInPeriod.length > 0;
                const last = obj.scoresInPeriod[obj.scoresInPeriod.length - 1];
                const first = obj.scoresInPeriod[0];
                const delta = obj.scoresInPeriod.length >= 2 ? last - first : undefined;
                return (
                  <div key={obj.id} style={{
                    padding: '16px 18px',
                    borderBottom: i < arr.length - 1 ? '1px solid var(--border-light)' : 'none',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)', marginBottom: 2 }}>{obj.name}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{obj.program}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Sparkline scores={obj.scoresInPeriod} color={obj.status === 'adquirido' ? 'var(--green)' : 'var(--primary)'} />
                        {delta !== undefined && (
                          <span style={{
                            fontSize: 12, fontWeight: 500,
                            color: delta > 0 ? 'var(--green)' : delta < 0 ? 'var(--red)' : 'var(--muted)',
                          }}>
                            {delta > 0 ? '+' : ''}{delta}%
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 12, alignItems: 'center' }}>
                      {hasScores ? (
                        <ProgressBar value={last} target={obj.target} />
                      ) : (
                        <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>Sem registros no período</span>
                      )}
                      <span style={{
                        fontSize: 11, fontWeight: 500, color: cfg.color,
                        background: obj.status === 'adquirido' ? 'var(--green-light)' : obj.status === 'em-andamento' ? 'var(--primary-light)' : 'var(--amber-light)',
                        border: `1px solid ${obj.status === 'adquirido' ? '#C0E0CE' : obj.status === 'em-andamento' ? '#C6DDD8' : '#F0DCBC'}`,
                        padding: '2px 7px', borderRadius: 3, textAlign: 'center',
                      }}>
                        {cfg.label}
                      </span>
                    </div>
                    {obj.status === 'adquirido' && (
                      <div style={{
                        marginTop: 8, display: 'flex', alignItems: 'center', gap: 5,
                        fontSize: 12.5, color: 'var(--green)',
                      }}>
                        <CheckIcon size={12} />
                        Objetivo com meta atingida.
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Analysis field */}
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '18px' }}>
            <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', marginBottom: 4 }}>
              Análise profissional (obrigatório)
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 12 }}>
              Este campo é de responsabilidade do profissional. As informações acima são apenas suporte — a interpretação clínica é sua.
            </div>
            <textarea
              value={analysis}
              onChange={e => { setAnalysis(e.target.value); setSaved(false); }}
              placeholder="Descreva a evolução clínica observada, pontos de destaque e direcionamentos para o próximo período…"
              rows={5}
              style={{
                width: '100%', padding: '10px 12px', border: '1px solid var(--border)',
                borderRadius: 5, fontSize: 13.5, color: 'var(--fg)', background: 'var(--bg)',
                outline: 'none', resize: 'vertical', lineHeight: 1.7, fontFamily: 'inherit',
              }}
              onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
              onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
            />

            {saveError && (
              <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px', marginTop: 10 }}>
                {saveError}
              </div>
            )}

            <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12, marginTop: 10 }}>
              {saved && <span style={{ fontSize: 12.5, color: 'var(--green)' }}>Relatório salvo.</span>}
              <button
                onClick={handleSave}
                disabled={saving || !profile || !analysis.trim()}
                style={{
                  padding: '8px 18px', background: 'var(--primary)', color: 'white',
                  border: 'none', borderRadius: 5, fontSize: 13, fontWeight: 500,
                  cursor: saving || !analysis.trim() ? 'not-allowed' : 'pointer', opacity: saving || !analysis.trim() ? 0.7 : 1,
                }}
              >
                {saving ? 'Salvando…' : 'Salvar relatório'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
