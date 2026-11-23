'use client';
import { useId } from 'react';
import type { ReactNode } from 'react';

/** Vector artwork; palette roles remain editable in the active theme, including dark mode. */
export function FolioArtwork({ name, fileKind, fallback }: { name: string; fileKind?: 'pdf' | 'word' | 'sheet' | 'file'; fallback: ReactNode }) {
  const id = useId().replaceAll(':', '');
  const folder = ['Folder', 'FolderOpen', 'FolderKanban', 'Archive'].includes(name);
  const document = fileKind || ['File', 'FileText', 'FileSpreadsheet', 'FileBadge', 'FileCheck2', 'FileSignature'].includes(name);
  const shield = ['Shield', 'ShieldCheck', 'BadgeCheck', 'Award'].includes(name);
  const chart = ['BarChart', 'BarChart3', 'ChartColumn'].includes(name);
  if (!folder && !document && !shield && !chart) return <>{fallback}</>;
  const kind = fileKind ?? (name === 'FileSpreadsheet' ? 'sheet' : 'file');
  const face = folder ? 'var(--primary)' : kind === 'pdf' ? 'var(--state-danger)' : kind === 'sheet' ? 'var(--state-success)' : 'var(--state-info)';
  const edge = folder ? 'var(--brand-gold-strong)' : face;
  const label = folder ? null : kind === 'pdf' ? 'PDF' : kind === 'word' ? 'W' : kind === 'sheet' ? 'X' : null;
  const labelInk = kind === 'pdf' ? 'var(--state-on-danger)' : kind === 'sheet' ? 'var(--state-on-success)' : 'var(--state-on-info)';
  return <>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0.9" y2="1"><stop stopColor={face} /><stop offset="1" stopColor={edge} /></linearGradient></defs>
    {folder ? <>
      <path d="M2 7V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v11H2Z" fill={edge} stroke={edge} />
      <path d="M3 8h18l-2 12H2Z" fill={`url(#${id})`} stroke={edge} />
      <path d="M5 7h14" stroke="var(--primary-foreground)" opacity=".2" />
    </> : shield ? <>
      <path d="m12 2 9 4v6c0 5-6 9-9 10-3-1-9-5-9-10V6Z" fill={`url(#${id})`} stroke={face} />
      <path d="m7 12 3 3 7-7" stroke={labelInk} />
    </> : chart ? <>
      <path d="M3 21h18" stroke={face} /><rect x="4" y="12" width="4" height="7" rx="1" fill={face} stroke={face} /><rect x="10" y="7" width="4" height="12" rx="1" fill={face} stroke={face} /><rect x="16" y="3" width="4" height="16" rx="1" fill={face} stroke={face} />
    </> : <>
      <path d="M5 2h9l5 5v15H5Z" fill={`url(#${id})`} stroke={face} />
      <path d="M14 2v5h5" fill="var(--card)" stroke="var(--card)" opacity=".6" />
      {label ? <text x="12" y="16" fill={labelInk} stroke="none" textAnchor="middle" fontSize={kind === 'pdf' ? 5 : 9} fontWeight="700" fontFamily="var(--font-sans)">{label}</text> : <path d="M8 11h8M8 15h8M8 18h5" stroke={labelInk} />}
    </>}
  </>;
}
