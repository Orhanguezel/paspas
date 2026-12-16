"use client";

import { forwardRef, useId } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, type LucideProps } from 'lucide-react';
import { assets } from './prism-icon-assets';

export type { LucideIcon } from 'lucide-react';
export { AlertTriangle, CheckCircle2, Loader2 };

type IconName = keyof typeof assets;

function prismIcon(name: IconName) {
  return forwardRef<SVGSVGElement, LucideProps>(function PrismIcon({ size = 24, className = '', ...props }, ref) {
    const id = useId();
    const asset: { src: string; row: number; column: number; cell?: number; width?: number; height?: number } = assets[name];
    const cell = asset.cell ?? 212;
    const x = asset.column * cell;
    const y = asset.row * cell;
    return (
      <svg ref={ref} aria-hidden={props['aria-label'] ? undefined : true} width={size} height={size}
        className={`ui-icon prism-source-icon ${className}`} viewBox={`${x} ${y} ${cell} ${cell}`} fill="none" stroke="none" {...props}>
        <defs>
          <filter id={`${id}-ink`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2 0 0 0 -1" />
          </filter>
          <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x={x} y={y} width={cell} height={cell} style={{ maskType: 'alpha' }}>
            <image href={asset.src} width={asset.width ?? 1484} height={asset.height ?? 1060} filter={`url(#${id}-ink)`} />
          </mask>
        </defs>
        <rect x={x} y={y} width={cell} height={cell} fill="var(--ui-action)" />
        <rect x={x} y={y} width={cell} height={cell} fill="var(--ui-on-action)" mask={`url(#${id}-mask)`} />
      </svg>
    );
  });
}

export const ArrowDownRight = prismIcon('ArrowDownRight');
export const ArrowLeft = prismIcon('ArrowLeft');
export const ArrowRight = prismIcon('ArrowRight');
export const ArrowUpRight = prismIcon('ArrowUpRight');
export const BarChart3 = prismIcon('BarChart3');
export const Building2 = prismIcon('Building2');
export const Check = prismIcon('Check');
export const ChevronRight = prismIcon('ChevronRight');
export const Clock3 = prismIcon('Clock3');
export const Database = prismIcon('Database');
export const DatabaseZap = prismIcon('DatabaseZap');
export const Download = prismIcon('Download');
export const ExternalLink = prismIcon('ExternalLink');
export const Filter = prismIcon('Filter');
export const Globe = prismIcon('Globe');
export const Info = prismIcon('Info');
export const Mail = prismIcon('Mail');
export const Package = prismIcon('Package');
export const Palette = prismIcon('Palette');
export const Phone = prismIcon('Phone');
export const Plus = prismIcon('Plus');
export const Radar = prismIcon('Radar');
export const RefreshCw = prismIcon('RefreshCw');
export const RotateCcw = prismIcon('RotateCcw');
export const Search = prismIcon('Search');
export const ShieldCheck = prismIcon('ShieldCheck');
export const Sparkles = prismIcon('Sparkles');
export const Target = prismIcon('Target');
export const TrendingUp = prismIcon('TrendingUp');
export const Truck = prismIcon('Truck');
export const UserCheck = prismIcon('UserCheck');
export const UserPlus = prismIcon('UserPlus');
export const Users = prismIcon('Users');
export const X = prismIcon('X');
export const XCircle = prismIcon('XCircle');
