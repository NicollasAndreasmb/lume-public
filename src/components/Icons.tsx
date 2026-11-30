/**
 * Arquivo: Icons.tsx
 *
 * Objetivo:
 * Centralizar os ícones SVG usados na interface, num único componente
 * base (Svg) para manter tamanho/traço consistentes.
 *
 * Responsabilidades:
 * - expor um componente por ícone (ex.: HomeIcon, PlusIcon, LockIcon);
 * - herdar cor do texto (stroke="currentColor") para combinar com o tema.
 *
 * Principais exportações:
 * - um componente por ícone usado nas telas (ver imports em src/views e
 *   src/components/Nav.tsx para a lista de uso)
 *
 * Links:
 * - usado por praticamente todas as views em src/views e por src/components/Nav.tsx
 */

type IconProps = { size?: number; className?: string };
type SVGProps = { size: number; className?: string; children: React.ReactNode };

function Svg({ size, className = '', children }: SVGProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ display: 'inline-block', flexShrink: 0 }}
    >
      {children}
    </svg>
  );
}

export function HomeIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M9 22V12h6v10"/></Svg>;
}

export function UsersIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></Svg>;
}

export function TargetIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></Svg>;
}

export function BarChartIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></Svg>;
}

export function UsersCheckIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></Svg>;
}

export function SettingsIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/></Svg>;
}

export function PlusIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></Svg>;
}

export function ArrowLeftIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></Svg>;
}

export function CheckIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><polyline points="20 6 9 17 4 12"/></Svg>;
}

export function XIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></Svg>;
}

export function AlertIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></Svg>;
}

export function ClockIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></Svg>;
}

export function ChevronRightIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><polyline points="9 18 15 12 9 6"/></Svg>;
}

export function ChevronDownIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><polyline points="6 9 12 15 18 9"/></Svg>;
}

export function SearchIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></Svg>;
}

export function UserIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></Svg>;
}

export function ShieldIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></Svg>;
}

export function ArrowUpIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></Svg>;
}

export function ArrowDownIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></Svg>;
}

export function MinusIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="5" y1="12" x2="19" y2="12"/></Svg>;
}

export function FileTextIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></Svg>;
}

export function LockIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></Svg>;
}

export function EditIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></Svg>;
}

export function HistoryIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 102.13-9.36L1 10"/></Svg>;
}

export function TrashIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6"/></Svg>;
}

export function LogIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></Svg>;
}

export function CalendarIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></Svg>;
}

export function ClipboardIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></Svg>;
}

export function SendIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></Svg>;
}

export function DownloadIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></Svg>;
}

export function EyeIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></Svg>;
}

/* Pictogramas de "Comportamentos observados" (NewSession.tsx) — representações
   esquemáticas e neutras, não literais, para apoio visual rápido durante o
   registro do atendimento. */

export function RepeatIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/></Svg>;
}

export function FrownIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><circle cx="12" cy="12" r="10"/><path d="M16 16s-1.5-2-4-2-4 2-4 2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></Svg>;
}

export function PalmIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><rect x="7" y="10" width="10" height="10" rx="2"/><line x1="9" y1="10" x2="9" y2="4"/><line x1="12" y1="10" x2="12" y2="3"/><line x1="15" y1="10" x2="15" y2="4"/></Svg>;
}

export function ImpactIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M12 2l2.4 6.4L21 9l-5 4.6L17.4 21 12 17.3 6.6 21 8 13.6 3 9l6.6-.6z"/></Svg>;
}

export function SelfAlertIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><circle cx="10" cy="7" r="4"/><path d="M17 21v-1a4 4 0 00-4-4H9a4 4 0 00-4 4v1"/><circle cx="18" cy="18" r="3.2"/><line x1="18" y1="16.6" x2="18" y2="18.2"/><line x1="18" y1="19.6" x2="18.01" y2="19.6"/></Svg>;
}

export function ExitIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></Svg>;
}

export function AccessibilityIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><circle cx="12" cy="4" r="1.6" fill="currentColor" stroke="none"/><path d="M5 8.5c3.5 1.2 10.5 1.2 14 0"/><path d="M12 9v5"/><path d="M12 14l-3.5 7"/><path d="M12 14l3.5 7"/><path d="M8.5 11.5L12 13l3.5-1.5"/></Svg>;
}

export function MenuIcon({ size = 16, className }: IconProps) {
  return <Svg size={size} className={className}><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></Svg>;
}
