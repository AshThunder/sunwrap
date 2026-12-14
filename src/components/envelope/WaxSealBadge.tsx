"use client";

import {
  AlertTriangle,
  FileText,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { SealVerdict } from "@/lib/types";

export interface VerdictVisualStyle {
  label: string;
  shortLabel: string;
  waxFill: string;
  waxRim: string;
  stampInk: string;
  pillBg: string;
  pillBorder: string;
  pillInk: string;
}

export function getVerdictStyle(verdict: SealVerdict): VerdictVisualStyle {
  switch (verdict) {
    case "gift-safe":
      return {
        label: "Gift-Safe Seal",
        shortLabel: "Gift-Safe",
        waxFill: "var(--seal-gold-wax)",
        waxRim: "var(--seal-gold-rim)",
        stampInk: "var(--seal-gold-stamp)",
        pillBg: "var(--seal-gold-bg)",
        pillBorder: "var(--seal-gold-wax)",
        pillInk: "var(--seal-gold-ink)",
      };
    case "caution":
      return {
        label: "Heads-Up Seal",
        shortLabel: "Heads-Up",
        waxFill: "var(--seal-amber-wax)",
        waxRim: "var(--seal-amber-rim)",
        stampInk: "var(--seal-amber-stamp)",
        pillBg: "var(--seal-amber-bg)",
        pillBorder: "var(--seal-amber-wax)",
        pillInk: "var(--seal-amber-ink)",
      };
    case "hold":
      return {
        label: "Hold Seal",
        shortLabel: "Hold",
        waxFill: "var(--seal-crimson-wax)",
        waxRim: "var(--seal-crimson-rim)",
        stampInk: "var(--seal-crimson-stamp)",
        pillBg: "var(--seal-crimson-bg)",
        pillBorder: "var(--seal-crimson-wax)",
        pillInk: "var(--seal-crimson-ink)",
      };
  }
}

interface WaxSealMedallionProps {
  verdict: SealVerdict;
  size?: number;
  className?: string;
}

export function WaxSealMedallion({
  verdict,
  size = 32,
  className = "",
}: WaxSealMedallionProps) {
  const style = getVerdictStyle(verdict);
  const iconSize = Math.round(size * 0.44);

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 40 40"
        className="w-full h-full drop-shadow-[0_2px_4px_rgba(35,27,21,0.18)]"
      >
        <path
          d="M20 2 C22.5 1.5 24.5 3 27 3.5 C29.5 4 32 5 33.5 7 C35.5 9 36 11.5 37 14 C38 16.5 38.5 19 37.5 21.5 C37 24 36.5 27 35 29 C33.5 31.5 31.5 33.5 29 35 C26.5 36.5 23.5 37.5 20.5 38 C17.5 38 15 37 12.5 36 C10 34.5 7.5 33 6 30.5 C4 28 3 25 2.5 22 C2 19 2.5 16 3.5 13.5 C4.5 10.5 6 8 8.5 6 C11 4 13.5 3 16.5 2.5 C18 2.2 19 2.1 20 2 Z"
          fill={style.waxFill}
          stroke={style.waxRim}
          strokeWidth="1.2"
        />
        <circle
          cx="20"
          cy="20"
          r="12.8"
          fill="none"
          stroke={style.stampInk}
          strokeOpacity="0.34"
          strokeWidth="0.9"
        />
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center"
        style={{ color: style.stampInk }}
      >
        {verdict === "gift-safe" && (
          <ShieldCheck size={iconSize} strokeWidth={1.75} />
        )}
        {verdict === "caution" && (
          <AlertTriangle size={iconSize} strokeWidth={1.75} />
        )}
        {verdict === "hold" && (
          <ShieldAlert size={iconSize} strokeWidth={1.75} />
        )}
      </span>
    </span>
  );
}

interface GiftSafeSealPillProps {
  verdict?: SealVerdict | null;
  loading?: boolean;
  onClick?: () => void;
  showReceiptCue?: boolean;
  compact?: boolean;
  className?: string;
}

export function GiftSafeSealPill({
  verdict,
  loading = false,
  onClick,
  showReceiptCue = true,
  compact = false,
  className = "",
}: GiftSafeSealPillProps) {
  if (loading || !verdict) {
    return (
      <span
        className={`inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-linen-tray)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink-muted)] animate-pulse ${className}`}
      >
        <span className="h-4 w-4 rounded-full bg-[var(--border-paper)]" />
        Checking safety...
      </span>
    );
  }

  const style = getVerdictStyle(verdict);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full border transition-all duration-150 hover:brightness-[0.98] active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)] whitespace-nowrap ${
        compact ? "pl-1.5 pr-2.5 py-1 text-[12px]" : "pl-1.5 pr-3 py-1.5 text-[13px]"
      } font-semibold ${className}`}
      style={{
        backgroundColor: style.pillBg,
        borderColor: style.pillBorder,
        color: style.pillInk,
      }}
      aria-label={`${style.label}. Open CoinGecko Evidence Receipt`}
    >
      <WaxSealMedallion verdict={verdict} size={compact ? 22 : 24} />
      <span>{compact ? style.shortLabel : style.label}</span>
      {showReceiptCue && (
        <span
          className="inline-flex items-center gap-1 pl-1.5 ml-0.5 border-l text-[11.5px] font-medium opacity-85"
          style={{ borderColor: "color-mix(in srgb, currentColor 28%, transparent)" }}
        >
          <FileText size={12} strokeWidth={1.5} />
          <span>Receipt</span>
        </span>
      )}
    </button>
  );
}
