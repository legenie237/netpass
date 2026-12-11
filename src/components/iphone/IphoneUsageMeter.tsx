import React from 'react';

interface Props {
  label: string;
  usedLabel: string;
  quotaLabel: string;
  percent: number;
  remainingLabel?: string;
  remainingValue?: string;
  warningLabel?: string;
  criticalLabel?: string;
  prominent?: boolean;
}

export function IphoneUsageMeter({
  label,
  usedLabel,
  quotaLabel,
  percent,
  remainingLabel,
  remainingValue,
  warningLabel,
  criticalLabel,
  prominent = false,
}: Props) {
  const safePercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  const tone = safePercent >= 90 ? 'critical' : safePercent >= 75 ? 'warning' : 'normal';
  const statusLabel = tone === 'critical' ? criticalLabel : tone === 'warning' ? warningLabel : undefined;

  return (
    <div className={prominent ? 'npv-usage-surface rounded-xl p-4 sm:p-5 space-y-3' : 'space-y-1.5'}>
      <div className="flex items-center justify-between gap-3">
        <span className={`font-semibold ${prominent ? 'text-sm' : 'text-[11px]'} text-[#0A0A0A]`}>
          {label}
        </span>
        <span className={`npv-usage-value-${tone} text-xs font-bold font-mono tabular-nums shrink-0`}>
          {statusLabel ? `${statusLabel} · ` : ''}{Math.round(safePercent)}%
        </span>
      </div>
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 font-mono tabular-nums">
        <span className={`${prominent ? 'text-lg sm:text-2xl' : 'text-[11px]'} font-bold text-[#0A0A0A]`}>
          {usedLabel}
          <span className="text-neutral-500 font-medium"> / {quotaLabel}</span>
        </span>
        {remainingLabel && remainingValue && (
          <span className="text-[11px] text-neutral-600 sm:text-right">
            {remainingLabel} <strong className="text-[#0A0A0A]">{remainingValue}</strong>
          </span>
        )}
      </div>
      <div
        className="npv-usage-track h-2.5 w-full rounded-full overflow-hidden"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(safePercent)}
        aria-valuetext={`${usedLabel} / ${quotaLabel}`}
      >
        <div
          className={`npv-usage-fill npv-usage-fill-${tone} h-full rounded-full transition-[width] duration-300`}
          style={{ width: `${safePercent}%` }}
        />
      </div>
    </div>
  );
}
