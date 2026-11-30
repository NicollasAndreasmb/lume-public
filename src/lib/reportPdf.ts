/**
 * Arquivo: reportPdf.ts
 *
 * Objetivo:
 * Gerar o PDF real do relatório de evolução (não mais via window.print()).
 *
 * Responsabilidades:
 * - montar o PDF (texto vetorial + a imagem do gráfico combinado, desenhado
 *   por src/lib/reportChart.ts) com jsPDF e disparar o download direto —
 *   sem depender da caixa de diálogo de impressão do navegador.
 *
 * Nota de bundle: jsPDF traz html2canvas+DOMPurify junto (~430KB), usados
 * só pelo recurso doc.html() que este arquivo não usa — por isso
 * src/views/Reports.tsx importa este módulo via import() dinâmico, só
 * quando o usuário clica em "Baixar PDF", em vez de estático no bundle
 * principal. O desenho do gráfico (usado sempre que há relatório gerado,
 * antes de qualquer clique) fica em reportChart.ts, que não importa jsPDF.
 *
 * Principais funções:
 * - generateReportPdf()
 *
 * Links:
 * - ver src/lib/reportChart.ts (drawCombinedChart/CHART_COLORS, reaproveitados
 *   aqui — inclui a nota "A VALIDAR COM A CLÍNICA" sobre o gráfico ser sempre
 *   incluído no PDF, sem opção de omitir)
 * - ver src/services/reports.ts (ReportData/ReportObjective/ReportScorePoint,
 *   a fonte dos dados desenhados aqui)
 * - ver src/views/Reports.tsx (único consumidor — chamado pelo botão
 *   "Baixar PDF" via import() dinâmico)
 */

import { jsPDF } from 'jspdf';
import type { ReportData } from '../services/reports';
import { CHART_COLORS, drawCombinedChart, formatBr, type ChartSeries } from './reportChart';

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export interface ReportPdfInput {
  clinicName: string;
  patientName: string;
  periodStart: string;
  periodEnd: string;
  periodEndExclusive: string;
  generatedByName: string;
  generatedByRole: string;
  generatedAt: string;
  data: ReportData;
  analysis: string;
}

const STATUS_LABEL: Record<string, string> = {
  'em-andamento': 'Em andamento',
  adquirido: 'Adquirido',
  introduzido: 'Introduzido',
  'em-espera': 'Em espera',
};

function buildChartImage(input: ReportPdfInput): string | null {
  const series: ChartSeries[] = input.data.objectives
    .map((o, i) => ({ name: o.name, color: CHART_COLORS[i % CHART_COLORS.length], points: o.scorePoints }))
    .filter(s => s.points.length > 0);

  if (series.length === 0) return null;

  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 380;
  drawCombinedChart(canvas, series, input.periodStart, input.periodEndExclusive);
  return canvas.toDataURL('image/png');
}

/** Gera e baixa o PDF do relatório diretamente — sem window.print(). */
export function generateReportPdf(input: ReportPdfInput): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(130, 125, 112);
  doc.text(input.clinicName.toUpperCase(), margin, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(18);
  doc.setTextColor(30, 28, 24);
  doc.text('Relatório de Evolução', margin, y);
  y += 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(input.patientName, margin, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 95, 84);
  doc.text(
    `Período: ${formatBr(input.periodStart)} a ${formatBr(input.periodEnd)}   ·   Gerado em ${formatBr(input.generatedAt)} por ${input.generatedByName} (${input.generatedByRole})`,
    margin,
    y,
  );
  y += 7;

  doc.setDrawColor(220, 216, 206);
  doc.line(margin, y, pageW - margin, y);
  y += 9;

  const stats = [
    { label: 'Atendimentos', value: String(input.data.sessionsCount) },
    { label: 'Horas totais', value: `${(input.data.totalMinutes / 60).toFixed(1)}h` },
    { label: 'Objetivos ativos', value: String(input.data.activeObjectivesCount) },
    { label: 'Objetivos adquiridos', value: String(input.data.acquiredObjectivesCount) },
  ];
  const statW = (pageW - margin * 2) / stats.length;
  stats.forEach((s, i) => {
    const x = margin + i * statW + statW / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(30, 28, 24);
    doc.text(s.value, x, y + 6, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(130, 125, 112);
    doc.text(s.label, x, y + 11, { align: 'center' });
  });
  y += 20;

  const chartImg = buildChartImage(input);
  if (chartImg) {
    ensureSpace(70);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(30, 28, 24);
    doc.text('Evolução geral — todos os objetivos trabalhados no período', margin, y);
    y += 5;

    const imgW = pageW - margin * 2;
    const imgH = imgW * (380 / 1000);
    ensureSpace(imgH + 4);
    doc.addImage(chartImg, 'PNG', margin, y, imgW, imgH);
    y += imgH + 5;

    doc.setFontSize(8);
    let legendX = margin;
    input.data.objectives.forEach((o, i) => {
      if (o.scorePoints.length === 0) return;
      const { r, g, b } = hexToRgb(CHART_COLORS[i % CHART_COLORS.length]);
      const w = doc.getTextWidth(o.name) + 9;
      if (legendX + w > pageW - margin) {
        legendX = margin;
        y += 5;
      }
      doc.setFillColor(r, g, b);
      doc.rect(legendX, y - 2.6, 3, 3, 'F');
      doc.setTextColor(80, 75, 65);
      doc.text(o.name, legendX + 5, y);
      legendX += w + 5;
    });
    y += 10;
  }

  ensureSpace(16);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 28, 24);
  doc.text('Evolução por objetivo', margin, y);
  y += 6;

  if (input.data.objectives.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(120, 115, 104);
    doc.text('Nenhum objetivo cadastrado para este paciente.', margin, y);
    y += 8;
  } else {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(130, 125, 112);
    doc.text('OBJETIVO / PROGRAMA', margin, y);
    doc.text('STATUS', margin + 100, y);
    doc.text('ÚLTIMO', margin + 135, y);
    doc.text('VARIAÇÃO', margin + 158, y);
    y += 2;
    doc.setDrawColor(220, 216, 206);
    doc.line(margin, y, pageW - margin, y);
    y += 6;

    input.data.objectives.forEach(obj => {
      ensureSpace(13);
      const last = obj.scoresInPeriod[obj.scoresInPeriod.length - 1];
      const first = obj.scoresInPeriod[0];
      const delta = obj.scoresInPeriod.length >= 2 ? Math.round(last - first) : undefined;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 28, 24);
      doc.text(obj.name, margin, y);
      doc.setFontSize(8);
      doc.setTextColor(140, 135, 122);
      doc.text(obj.program, margin, y + 4);

      doc.setFontSize(9);
      doc.setTextColor(60, 56, 48);
      doc.text(STATUS_LABEL[obj.status] ?? obj.status, margin + 100, y);
      doc.text(last !== undefined ? `${last}%` : '—', margin + 135, y);
      doc.text(delta !== undefined ? `${delta > 0 ? '+' : ''}${delta}%` : '—', margin + 158, y);

      y += 8;
      doc.setDrawColor(240, 238, 232);
      doc.line(margin, y - 2.5, pageW - margin, y - 2.5);
      y += 2;
    });
  }

  y += 4;
  ensureSpace(20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(30, 28, 24);
  doc.text('Análise profissional', margin, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(50, 46, 40);
  const lines = doc.splitTextToSize(input.analysis, pageW - margin * 2) as string[];
  lines.forEach(line => {
    ensureSpace(6);
    doc.text(line, margin, y);
    y += 5.2;
  });

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(160, 155, 145);
    doc.text(`L.U.M.E. — página ${p} de ${pageCount}`, pageW / 2, pageH - 8, { align: 'center' });
  }

  doc.save(`relatorio-${slugify(input.patientName)}-${input.periodStart}-a-${input.periodEnd}.pdf`);
}
