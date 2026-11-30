/**
 * Arquivo: avatarColor.ts
 *
 * Objetivo:
 * Cor determinística para o avatar de iniciais de um paciente ou usuário
 * (mesmo id sempre gera a mesma cor) — puramente decorativo/identificador,
 * sem nenhum significado clínico ou de status (isso já é coberto por
 * StatusBadge/STATUS_CFG em cada tela).
 *
 * Responsabilidades:
 * - hashear o id (de paciente ou profile) e escolher uma cor dentre as já
 *   usadas em CHART_COLORS (src/lib/reportChart.ts) — reaproveita a mesma
 *   paleta categórica em vez de introduzir tons novos.
 *
 * Principais funções:
 * - avatarColorFor()
 *
 * Links:
 * - ver src/lib/reportChart.ts (CHART_COLORS, fonte única da paleta)
 * - usado por src/views/{Home,Patients,PatientProfile,Settings,Supervision}.tsx
 *   (avatar de iniciais de paciente ou usuário)
 */

import { CHART_COLORS } from './reportChart';

export function avatarColorFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return CHART_COLORS[Math.abs(hash) % CHART_COLORS.length];
}
