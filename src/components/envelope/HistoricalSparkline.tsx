"use client";

import { useId } from "react";
import {
  cleanCopy,
  convertUsdToFiat,
  formatFiat,
  formatSignedPercent,
} from "@/lib/format";
import type { FiatCurrency, HistoricalStory } from "@/lib/types";

interface HistoricalSparklineProps {
  history: HistoricalStory | null | undefined;
  symbol: string;
  fiatCurrency: FiatCurrency;
  fiatRates: Partial<Record<FiatCurrency, number>>;
  giftAmountUsd: number;
  loading?: boolean;
}

export function HistoricalSparkline({
  history,
  symbol,
  fiatCurrency,
  fiatRates,
  giftAmountUsd,
  loading = false,
}: HistoricalSparklineProps) {
  const gradId = useId();

  if (loading) {
    return (
      <div className="rounded-[8px] bg-[var(--bg-linen)]/80 border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-4">
        <div className="space-y-2 flex-1">
          <div className="h-3.5 w-32 rounded bg-[var(--bg-linen-tray)] animate-pulse" />
          <div className="h-4 w-52 rounded bg-[var(--bg-linen-tray)] animate-pulse" />
        </div>
        <div className="h-[42px] w-[132px] rounded bg-[var(--bg-linen-tray)] animate-pulse shrink-0" />
      </div>
    );
  }

  if (!history || history.sparkline.length < 2) {
    return (
      <div className="rounded-[8px] bg-[var(--bg-linen)]/75 border border-[var(--border-subtle)] px-3.5 py-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[12px] font-medium text-[var(--ink-muted)]">
            Price journey (CoinGecko)
          </p>
          <p className="text-[13px] leading-[1.45] text-[var(--ink-secondary)] mt-0.5">
            This market is very new, so multi-day price history is still forming.
          </p>
        </div>
      </div>
    );
  }

  const points = history.sparkline;
  const prices = points.map((p) => p.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const range = maxPrice - minPrice || Math.max(maxPrice * 0.01, 1e-9);

  const width = 140;
  const height = 42;
  const padX = 4;
  const padY = 5;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = points.map((pt, i) => {
    const x = padX + (i / (points.length - 1)) * innerW;
    const y = padY + (1 - (pt.price - minPrice) / range) * innerH;
    return { x, y };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const last = coords[coords.length - 1];
  const first = coords[0];
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(
    1
  )} ${height} Z`;

  const isPositive = history.changePct >= 0;
  const strokeColor = isPositive ? "#176B4B" : "#B8422A";

  // Build localized sentence matching current fiat currency & amount
  const scaledPastValueUsd =
    history.giftAmountUsd > 0 && giftAmountUsd > 0
      ? (history.pastValueTodayUsd / history.giftAmountUsd) * giftAmountUsd
      : history.pastValueTodayUsd;

  const startFiat = formatFiat(
    convertUsdToFiat(giftAmountUsd || history.giftAmountUsd, fiatCurrency, fiatRates),
    fiatCurrency
  );
  const endFiat = formatFiat(
    convertUsdToFiat(scaledPastValueUsd, fiatCurrency, fiatRates),
    fiatCurrency
  );

  const windowPhrase =
    history.days >= 150
      ? `${Math.round(history.days / 30)} months ago`
      : history.days > 1
        ? `${Math.round(history.days)} days ago`
        : "24 hours ago";

  const localizedStory =
    Number.isFinite(scaledPastValueUsd) && scaledPastValueUsd > 0
      ? `${windowPhrase}, a ${startFiat} gift of ${symbol} would be worth ${endFiat} today (${formatSignedPercent(
          history.changePct
        )}).`
      : cleanCopy(history.headline);

  return (
    <div className="rounded-[8px] bg-[var(--bg-linen)]/80 border border-[var(--border-subtle)] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[11.5px] font-medium text-[var(--ink-muted)]">
            {history.days > 1 ? `${Math.round(history.days)}-day journey` : "Recent journey"}
          </span>
          <span
            className="text-[11.5px] font-semibold tabular-nums"
            style={{ color: strokeColor }}
          >
            {formatSignedPercent(history.changePct)}
          </span>
        </div>
        <p className="text-[13px] leading-[1.45] text-[var(--ink-secondary)] mt-0.5">
          {localizedStory}
        </p>
      </div>

      <div className="shrink-0 self-end sm:self-center">
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="overflow-visible"
          role="img"
          aria-label={`${symbol} price trend ${formatSignedPercent(history.changePct)}`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.16" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#${gradId})`} />
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx={last.x}
            cy={last.y}
            r="2.8"
            fill={strokeColor}
            stroke="var(--surface-parchment)"
            strokeWidth="1.2"
          />
        </svg>
      </div>
    </div>
  );
}
