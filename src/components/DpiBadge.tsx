import React from 'react';
import { getDpiStatus } from '../utils/cropMath';

interface DpiBadgeProps {
  dpi: number;
  compact?: boolean;
}

export const DpiBadge: React.FC<DpiBadgeProps> = ({ dpi, compact = false }) => {
  const status = getDpiStatus(dpi);

  const colorClasses =
    status.level === 'good'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status.level === 'acceptable'
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-rose-50 text-rose-700 border-rose-200';

  const dotClass =
    status.level === 'good'
      ? 'bg-emerald-500'
      : status.level === 'acceptable'
        ? 'bg-amber-500'
        : 'bg-rose-500';

  return (
    <span
      title={`${dpi} DPI — ${status.label}`}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight ${colorClasses}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} />
      <span>{dpi} DPI</span>
      {!compact && <span className="opacity-85">· {status.label}</span>}
    </span>
  );
};
