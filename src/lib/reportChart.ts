/**
 * Arquivo: reportChart.ts
 *
 * Objetivo:
 * Desenhar o gráfico combinado que une, num único gráfico em larga escala,
 * a evolução de todos os objetivos trabalhados por um paciente no período
 * de um relatório.
 *
 * Responsabilidades:
 * - desenhar o gráfico num <canvas> (mesma técnica "à mão", sem biblioteca
 *   de gráficos, já usada nos sparklines de src/views/Reports.tsx e
 *   src/views/Objectives.tsx — só em escala maior e com várias séries, uma
 *   por objetivo, no mesmo eixo de tempo real).
 *
 * Nota: separado de src/lib/reportPdf.ts de propósito — este arquivo não
 * importa jsPDF, então a pré-visualização em tela (sempre visível quando
 * há relatório gerado) não paga o custo de bundle do jsPDF+html2canvas;
 * só o botão "Baixar PDF" carrega isso, via import() dinâmico.
 *
 * A VALIDAR COM A CLÍNICA: o gráfico combinado é desenhado sempre que há
 * relatório gerado, sem opção de omitir — herdado do protótipo. O
 * documento de produto (docs/LUME-CONTEXTO-PRODUTO.md, seção 18) trata
 * "gráfico automático vs. escolhido pelo profissional" como uma decisão
 * de produto ainda em aberto, não confirmada. Não altere este
 * comportamento sem essa decisão.
 *
 * Principais funções:
 * - drawCombinedChart()
 *
 * Links:
 * - ver src/lib/reportPdf.ts (reaproveita esta função para a imagem do PDF)
 * - ver src/views/Reports.tsx (pré-visualização em tela)
 */

export const CHART_COLORS = ['#3D7068', '#C97A3D', '#5B7FBD', '#A25B8F', '#4E9A5A', '#B8542E', '#6B6BA8', '#9A9184'];

export function formatBr(dateStr: string): string {
  const [y, m, d] = dateStr.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export interface ChartSeries {
  name: string;
  color: string;
  points: { date: string; score: number }[];
}

/**
 * Desenha o gráfico combinado num canvas já dimensionado. Eixo X é tempo
 * real (periodStart a periodEndExclusive), eixo Y é 0-100%.
 */
export function drawCombinedChart(
  canvas: HTMLCanvasElement,
  series: ChartSeries[],
  periodStart: string,
  periodEndExclusive: string,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const marginLeft = 46;
  const marginRight = 16;
  const marginTop = 16;
  const marginBottom = 34;
  const chartW = W - marginLeft - marginRight;
  const chartH = H - marginTop - marginBottom;

  const startMs = new Date(`${periodStart}T00:00:00`).getTime();
  const endMs = new Date(`${periodEndExclusive}T00:00:00`).getTime();
  const span = Math.max(endMs - startMs, 86_400_000);

  const xOf = (dateStr: string) => marginLeft + ((new Date(dateStr).getTime() - startMs) / span) * chartW;
  const yOf = (score: number) => marginTop + chartH - (Math.min(Math.max(score, 0), 100) / 100) * chartH;

  ctx.lineWidth = 1;
  ctx.strokeStyle = '#E4E1DA';
  ctx.fillStyle = '#8A8578';
  ctx.font = '12px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  [0, 25, 50, 75, 100].forEach(v => {
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(marginLeft, y);
    ctx.lineTo(marginLeft + chartW, y);
    ctx.stroke();
    ctx.fillText(`${v}%`, marginLeft - 8, y);
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(formatBr(periodStart), marginLeft, marginTop + chartH + 8);
  ctx.textAlign = 'right';
  ctx.fillText(formatBr(periodEndExclusive), marginLeft + chartW, marginTop + chartH + 8);

  series.forEach(s => {
    if (s.points.length === 0) return;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = 2.2;
    if (s.points.length > 1) {
      ctx.beginPath();
      s.points.forEach((p, i) => {
        const x = xOf(p.date);
        const y = yOf(p.score);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    s.points.forEach(p => {
      ctx.beginPath();
      ctx.arc(xOf(p.date), yOf(p.score), 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
  });
}
