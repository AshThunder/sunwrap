"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import confetti from "canvas-confetti";
import {
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  cleanCopy,
  computeTokenAmountFromUsd,
  convertUsdToFiat,
  formatFiat,
  formatTokenAmount,
  formatUsdPrice,
  getAssetCategoryLabel,
  getOccasionMeta,
} from "@/lib/format";
import {
  FIAT_CURRENCIES,
  type EnvelopeOccasion,
  type FiatCurrency,
  type TokenEvaluationResponse,
} from "@/lib/types";
import { HistoricalSparkline } from "./HistoricalSparkline";
import { PostageStamp } from "./PostageStamp";
import { TokenAvatar } from "./TokenAvatar";
import { GiftSafeSealPill } from "./WaxSealBadge";

export type EnvelopePhase = "sealed" | "cracking" | "opening" | "unwrapped";

export interface GiftEnvelopeHandle {
  unwrap: () => void;
  reseal: () => void;
}

export interface GiftEnvelopeProps {
  ref?: Ref<GiftEnvelopeHandle>;
  occasion: EnvelopeOccasion;
  toName: string;
  fromName: string;
  message: string;
  /** Gift amount in USD (canonical reference for live valuation & quotes). */
  amountUsd: number;
  /** Optional explicit token amount string (e.g., from live funded escrow balance). */
  overrideTokenAmount?: number | null;
  fiatCurrency: FiatCurrency;
  fiatRates: Partial<Record<FiatCurrency, number>>;
  /** Optional currency switcher directly inside unwrapped card (used on /gift). */
  onFiatCurrencyChange?: (code: FiatCurrency) => void;
  evaluation: TokenEvaluationResponse | null;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Controlled unwrap state (optional). */
  unwrapped?: boolean;
  onUnwrappedChange?: (isUnwrapped: boolean) => void;
  onInspectReceipt?: () => void;
  /** Contextual actions rendered at the bottom of the unwrapped card. */
  cardActions?: ReactNode;
  /** Optional badge label rendered in the card header or above sealed envelope. */
  sealedHint?: string;
  compact?: boolean;
}

export function GiftEnvelope({
  ref,
  occasion,
  toName,
  fromName,
  message,
  amountUsd,
  overrideTokenAmount = null,
  fiatCurrency,
  fiatRates,
  onFiatCurrencyChange,
  evaluation,
  loading = false,
  error = null,
  onRetry,
  unwrapped,
  onUnwrappedChange,
  onInspectReceipt,
  cardActions,
  sealedHint,
  compact = false,
}: GiftEnvelopeProps) {
  const [animPhase, setAnimPhase] = useState<EnvelopePhase>(
    unwrapped ? "unwrapped" : "sealed"
  );
  const sealBtnRef = useRef<HTMLButtonElement | null>(null);
  const timersRef = useRef<number[]>([]);

  // Derive active phase cleanly without calling setState synchronously inside an effect
  const phase: EnvelopePhase =
    animPhase === "cracking" || animPhase === "opening"
      ? animPhase
      : unwrapped !== undefined
        ? unwrapped
          ? "unwrapped"
          : "sealed"
        : animPhase;

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const fireSubtleConfetti = useCallback(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let originX = 0.5;
    let originY = 0.5;
    const rect = sealBtnRef.current?.getBoundingClientRect();
    if (rect) {
      originX = (rect.left + rect.width / 2) / window.innerWidth;
      originY = (rect.top + rect.height / 2) / window.innerHeight;
    }

    const occMeta = getOccasionMeta(occasion);
    const verdict = evaluation?.seal?.verdict;
    const colors =
      verdict === "hold"
        ? ["#A62632", "#E39B34", "#F3E8D2"]
        : verdict === "caution"
          ? ["#E39B34", "#D4A135", "#F3E8D2"]
          : occMeta.confettiColors;

    void confetti({
      particleCount: 24,
      spread: 58,
      startVelocity: 24,
      gravity: 0.9,
      scalar: 0.78,
      ticks: 110,
      origin: {
        x: Math.min(0.92, Math.max(0.08, originX)),
        y: Math.min(0.85, Math.max(0.15, originY)),
      },
      colors,
      disableForReducedMotion: true,
    });
  }, [evaluation?.seal?.verdict, occasion]);

  const triggerUnwrap = useCallback(() => {
    if (phase !== "sealed") return;
    clearTimers();

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      setAnimPhase("unwrapped");
      onUnwrappedChange?.(true);
      return;
    }

    setAnimPhase("cracking");
    fireSubtleConfetti();

    const t1 = window.setTimeout(() => {
      setAnimPhase("opening");
    }, 240);

    const t2 = window.setTimeout(() => {
      setAnimPhase("unwrapped");
      onUnwrappedChange?.(true);
    }, 760);

    timersRef.current = [t1, t2];
  }, [clearTimers, fireSubtleConfetti, onUnwrappedChange, phase]);

  const handleReseal = useCallback(() => {
    clearTimers();
    setAnimPhase("sealed");
    onUnwrappedChange?.(false);
  }, [clearTimers, onUnwrappedChange]);

  useImperativeHandle(
    ref,
    () => ({
      unwrap: triggerUnwrap,
      reseal: handleReseal,
    }),
    [handleReseal, triggerUnwrap]
  );

  const occMeta = getOccasionMeta(occasion);
  const asset = evaluation?.asset ?? null;
  const seal = evaluation?.seal ?? null;
  const verdict = seal?.verdict ?? null;

  // Wax seal color override rule: Crimson Hold overrides occasion wax BEFORE opening!
  const sealVars: CSSProperties =
    verdict === "hold"
      ? ({
          "--active-seal-wax": "var(--seal-crimson-wax)",
          "--active-seal-rim": "var(--seal-crimson-rim)",
          "--active-seal-ink": "var(--seal-crimson-stamp)",
        } as CSSProperties)
      : ({
          "--active-seal-wax": "var(--occ-wax)",
          "--active-seal-rim": "var(--occ-wax-rim)",
          "--active-seal-ink": "var(--occ-wax-ink)",
        } as CSSProperties);

  const safeToName = cleanCopy(toName || "a friend");
  const safeFromName = cleanCopy(fromName || "Someone thoughtful");
  const safeMessage = cleanCopy(
    message || occMeta.starterNotes[0].text
  );

  // Compute live fiat & token valuation
  const effectiveTokenQty =
    overrideTokenAmount !== null && overrideTokenAmount > 0
      ? overrideTokenAmount
      : computeTokenAmountFromUsd(amountUsd, asset?.priceUsd);

  const liveUsdValue =
    overrideTokenAmount !== null &&
    overrideTokenAmount > 0 &&
    asset?.priceUsd &&
    asset.priceUsd > 0
      ? overrideTokenAmount * asset.priceUsd
      : amountUsd;

  const liveFiatValue = convertUsdToFiat(liveUsdValue, fiatCurrency, fiatRates);

  // Jupiter real cash-out calculation
  const cashoutUsd =
    seal?.realCashoutUsd ?? evaluation?.cashoutQuote?.outUsdValue ?? null;
  const cashoutPct = seal?.cashoutEfficiencyPct ?? null;
  const cashoutOutputSymbol =
    asset?.symbol?.toUpperCase() === "USDC" ? "SOL" : "USDC";

  // Scale Jupiter quote proportionally if overrideTokenAmount differs from evaluated amountUsd
  const scaledCashoutUsd =
    cashoutUsd !== null && amountUsd > 0 && liveUsdValue !== amountUsd
      ? (cashoutUsd / amountUsd) * liveUsdValue
      : cashoutUsd;

  const isCashoutHealthy = cashoutPct !== null && cashoutPct >= 96;
  const isCashoutCaution =
    cashoutPct !== null && cashoutPct >= 92 && cashoutPct < 96;

  return (
    <div
      className="envelope-stage relative w-full max-w-[540px] mx-auto"
      data-occasion={occasion}
      data-state={phase}
      style={sealVars}
    >
      {/* 1. CLOSED / OPENING ENVELOPE SHELL */}
      {phase !== "unwrapped" && (
        <div className="space-y-3">
          <div className="envelope-shell relative aspect-[1.38/1] sm:aspect-[1.46/1] w-full rounded-[6px]">
            {/* Layer A: Envelope Back Wall & Patterned Stationery Liner */}
            <div className="envelope-back absolute inset-0 rounded-[6px] overflow-hidden" />

            {/* Layer B: Rising Card Peek during opening */}
            <div className="envelope-card-peek absolute inset-x-4 top-3 bottom-3 rounded-[4px]" />

            {/* Layer C: Front Pocket with SVG Diagonal Fold Seams */}
            <div className="envelope-pocket absolute inset-0 rounded-[6px] overflow-hidden pointer-events-none z-[20]">
              <svg
                viewBox="0 0 540 370"
                preserveAspectRatio="none"
                className="w-full h-full"
                aria-hidden="true"
              >
                <polygon points="0,0 270,196 0,370" fill="var(--occ-envelope-bg)" />
                <polygon
                  points="540,0 270,196 540,370"
                  fill="var(--occ-envelope-bg)"
                />
                <polygon
                  points="0,370 270,174 540,370"
                  fill="var(--occ-envelope-flap)"
                />
                <polyline
                  points="0,370 270,174 540,370"
                  fill="none"
                  stroke="var(--border-paper)"
                  strokeWidth="1.2"
                  opacity="0.7"
                />
              </svg>
            </div>

            {/* Layer D: Bottom Addressing & Token Tag on Front Pocket (z: 25, sits cleanly below closed flap apex) */}
            <div className="envelope-front-meta absolute inset-x-0 bottom-0 p-4 sm:p-6 flex items-end justify-between gap-3 pointer-events-none z-[25]">
              <div className="min-w-0">
                <p
                  className="font-serif italic text-[22px] sm:text-[26px] leading-[1.15] pb-0.5 truncate"
                  style={{ color: "var(--occ-envelope-ink)" }}
                >
                  For {safeToName}
                </p>
                <p
                  className="text-[12.5px] sm:text-[13px] opacity-85 truncate"
                  style={{ color: "var(--occ-envelope-ink)" }}
                >
                  From {safeFromName}
                </p>
              </div>

              {asset && (
                <span
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold backdrop-blur-xs shrink-0"
                  style={{
                    backgroundColor:
                      occasion === "lucky"
                        ? "rgba(255, 245, 225, 0.16)"
                        : "rgba(255, 253, 249, 0.72)",
                    color: "var(--occ-envelope-ink)",
                    border:
                      occasion === "lucky"
                        ? "1px solid rgba(255, 245, 225, 0.3)"
                        : "1px solid var(--border-subtle)",
                  }}
                >
                  <span>{asset.symbol}</span>
                  <span className="opacity-65">·</span>
                  <span className="tabular-nums">
                    {formatFiat(liveFiatValue, fiatCurrency)}
                  </span>
                </span>
              )}
            </div>

            {/* Layer E: 3D Hinged Top Triangular Flap (z: 30 -> 5 when opening) */}
            <div className="envelope-flap-wrap absolute inset-x-0 top-0 h-[56%]">
              <div className="envelope-flap-face envelope-flap-front">
                <svg
                  viewBox="0 0 540 210"
                  preserveAspectRatio="none"
                  className="w-full h-full"
                  aria-hidden="true"
                >
                  <polygon
                    points="0,0 540,0 270,204"
                    fill="var(--occ-envelope-flap)"
                  />
                  <polyline
                    points="0,0 270,204 540,0"
                    fill="none"
                    stroke="var(--border-paper)"
                    strokeWidth="1.2"
                  />
                </svg>
              </div>
              <div className="envelope-flap-face envelope-flap-inside">
                <svg
                  viewBox="0 0 540 210"
                  preserveAspectRatio="none"
                  className="w-full h-full"
                  aria-hidden="true"
                >
                  <polygon
                    points="0,0 540,0 270,204"
                    fill="var(--occ-liner-bg)"
                  />
                </svg>
              </div>
            </div>

            {/* Layer E2: Top Stationery Keepsake Label & Postage Stamp ABOVE Closed Flap (z: 35, fades smoothly as flap opens) */}
            <div
              className={`absolute inset-x-0 top-0 p-4 sm:p-6 flex items-start justify-between gap-2 pointer-events-none z-[35] transition-opacity duration-200 ${
                phase === "opening" ? "opacity-0" : "opacity-100"
              }`}
            >
              <div className="space-y-1">
                <span
                  className="inline-block text-[10.5px] sm:text-[11px] font-semibold tracking-[0.09em] uppercase opacity-80"
                  style={{ color: "var(--occ-envelope-ink)" }}
                >
                  Sunwrap Keepsake
                </span>
                {verdict === "hold" && (
                  <span className="flex items-center gap-1 rounded-full bg-[var(--seal-crimson-bg)] border border-[var(--seal-crimson-wax)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--seal-crimson-ink)] w-fit shadow-xs">
                    <ShieldAlert size={12} strokeWidth={1.6} />
                    <span>Hold Seal warning</span>
                  </span>
                )}
                {verdict === "caution" && (
                  <span className="flex items-center gap-1 rounded-full bg-[var(--seal-amber-bg)] border border-[var(--seal-amber-wax)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--seal-amber-ink)] w-fit shadow-xs">
                    <AlertTriangle size={12} strokeWidth={1.6} />
                    <span>Heads-Up Seal</span>
                  </span>
                )}
              </div>
              <PostageStamp occasion={occasion} />
            </div>

            {/* Layer F: Interactive Scalloped Embossed Wax Seal Button */}
            <button
              ref={sealBtnRef}
              type="button"
              onClick={triggerUnwrap}
              aria-label={`Break wax seal to unwrap gift for ${safeToName}`}
              aria-expanded={false}
              className="wax-seal-btn absolute z-[40] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--wax-terracotta)]"
            >
              <svg
                viewBox="0 0 80 80"
                className="w-full h-full drop-shadow-[0_6px_12px_rgba(35,27,21,0.22)]"
              >
                {verdict === "caution" && (
                  <circle
                    cx="40"
                    cy="40"
                    r="38"
                    fill="none"
                    stroke="var(--seal-amber-wax)"
                    strokeWidth="2.4"
                    strokeDasharray="4 3"
                  />
                )}
                <path
                  d="M40 4 C45 3 49 6 54 7 C59 8 64 10 67 14 C71 18 72 23 74 28 C76 33 77 38 75 43 C74 48 73 54 70 58 C67 63 63 67 58 70 C53 73 47 75 41 76 C35 76 30 74 25 72 C20 69 15 66 12 61 C8 56 6 50 5 44 C4 38 5 32 7 27 C9 21 12 16 17 12 C22 8 27 6 33 5 C36 4.5 38 4.2 40 4 Z"
                  fill="var(--active-seal-wax, var(--occ-wax))"
                  stroke="var(--active-seal-rim, var(--occ-wax-rim))"
                  strokeWidth="2"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="25"
                  fill="none"
                  stroke="var(--active-seal-ink, var(--occ-wax-ink))"
                  strokeOpacity="0.34"
                  strokeWidth="1.2"
                />
                <circle
                  cx="40"
                  cy="40"
                  r="21.5"
                  fill="none"
                  stroke="var(--active-seal-ink, var(--occ-wax-ink))"
                  strokeOpacity="0.18"
                  strokeWidth="0.8"
                />
                {/* Crisp fracture line visible during cracking phase */}
                <path
                  className="wax-crack-line"
                  d="M24 22 L37 36 L44 39 L56 58"
                  fill="none"
                  stroke="#FFFDF9"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <span
                className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5"
                style={{ color: "var(--active-seal-ink, var(--occ-wax-ink))" }}
              >
                {verdict === "hold" ? (
                  <ShieldAlert size={22} strokeWidth={1.7} />
                ) : verdict === "caution" ? (
                  <AlertTriangle size={21} strokeWidth={1.7} />
                ) : verdict === "gift-safe" ? (
                  <ShieldCheck size={22} strokeWidth={1.7} />
                ) : (
                  <Sparkles size={20} strokeWidth={1.6} />
                )}
                <span className="text-[9px] font-bold uppercase tracking-[0.12em] leading-none">
                  Open
                </span>
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-[12.5px] text-[var(--ink-muted)]">
              {sealedHint || "Tap the embossed wax seal to open this envelope."}
            </p>
            {verdict && onInspectReceipt && (
              <GiftSafeSealPill
                verdict={verdict}
                loading={loading}
                onClick={onInspectReceipt}
                compact
              />
            )}
          </div>
        </div>
      )}

      {/* 2. UNWRAPPED COTTON-RAG GREETING CARD */}
      {phase === "unwrapped" && (
        <div className="space-y-2.5">
          <article
            className={`greeting-card stationery-card-frame relative z-[35] rounded-[4px] bg-[var(--occ-card-tint)] ${
              compact ? "p-5 sm:p-6" : "p-6 sm:p-8"
            }`}
          >
            {/* Zone 1: Card Header Bar */}
            <div className="relative z-10 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span
                  className="text-[11px] font-semibold uppercase tracking-[0.09em]"
                  style={{ color: "var(--occ-trim)" }}
                >
                  {occMeta.label}
                </span>
                <h3 className="font-serif italic text-[23px] sm:text-[26px] font-medium leading-[1.18] pb-0.5 text-[var(--ink-primary)] truncate">
                  For {safeToName}
                </h3>
              </div>

              <div className="flex items-start gap-2.5 shrink-0">
                <div className="pt-0.5">
                  <GiftSafeSealPill
                    verdict={verdict}
                    loading={loading && !seal}
                    onClick={onInspectReceipt}
                    compact={compact}
                  />
                </div>
                <PostageStamp
                  occasion={occasion}
                  size={compact ? "sm" : "md"}
                  className="hidden sm:grid"
                />
              </div>
            </div>

            {/* Honest Error Banner (if CoinGecko / Jupiter temporarily rate-limited) */}
            {error && !loading && (
              <div className="relative z-10 mt-4 rounded-[8px] border border-[var(--seal-amber-wax)] bg-[var(--seal-amber-bg)] px-3.5 py-2.5 flex items-center justify-between gap-3">
                <p className="text-[12.5px] leading-[1.45] text-[var(--seal-amber-ink)]">
                  Live market data is taking a moment to refresh.
                </p>
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="rounded-full border border-[var(--seal-amber-rim)] bg-[var(--surface-parchment)] px-3 py-1 text-[12px] font-semibold text-[var(--seal-amber-ink)] hover:bg-[var(--bg-linen)] whitespace-nowrap cursor-pointer"
                  >
                    Try again
                  </button>
                )}
              </div>
            )}

            {/* Zone 2: Hero Gift Valuation Plate */}
            <div
              className={`relative z-10 border-t border-[var(--border-subtle)] ${
                compact ? "mt-3.5 pt-3" : "mt-5 pt-4"
              }`}
            >
              {loading && !asset ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-full bg-[var(--bg-linen-tray)] animate-pulse" />
                    <div className="space-y-1.5">
                      <div className="h-4 w-36 rounded bg-[var(--bg-linen-tray)] animate-pulse" />
                      <div className="h-3 w-24 rounded bg-[var(--bg-linen-tray)] animate-pulse" />
                    </div>
                  </div>
                  <div className="h-10 w-36 rounded bg-[var(--bg-linen-tray)] animate-pulse" />
                  <div className="h-4 w-56 rounded bg-[var(--bg-linen-tray)] animate-pulse" />
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <TokenAvatar
                        logoUrl={asset?.logoUrl}
                        symbol={asset?.symbol || "SOL"}
                        name={asset?.name}
                        size={36}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-[15px] text-[var(--ink-primary)] truncate">
                            {asset?.name || "Loading live Solana token"}
                          </span>
                          {asset && (
                            <span className="rounded-full bg-[var(--bg-linen)] border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]">
                              {getAssetCategoryLabel(asset.category, asset.isRwa)}
                            </span>
                          )}
                        </div>
                        {asset?.isRwa &&
                          asset.rwaUnderlyingPriceUsd &&
                          asset.rwaUnderlyingPriceUsd > 0 && (
                            <p className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 tabular-nums">
                              Reference underlying spot:{" "}
                              {formatUsdPrice(asset.rwaUnderlyingPriceUsd)} (CoinGecko RWA)
                            </p>
                          )}
                      </div>
                    </div>

                    {onFiatCurrencyChange && (
                      <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-muted)]">
                        <span className="sr-only">Display currency</span>
                        <select
                          value={fiatCurrency}
                          onChange={(e) =>
                            onFiatCurrencyChange(e.target.value as FiatCurrency)
                          }
                          aria-label="Choose local display currency"
                          className="rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] px-2.5 py-1 text-[12px] font-semibold text-[var(--ink-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
                        >
                          {FIAT_CURRENCIES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.code.toUpperCase()} ({c.symbol})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>

                  {/* Primary Live Valuation Figure */}
                  <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                    <span className="text-[32px] sm:text-[38px] font-bold leading-[1.08] tracking-[-0.03em] text-[var(--ink-primary)] tabular-nums">
                      {formatFiat(liveFiatValue, fiatCurrency)}
                    </span>
                    <span className="text-[14px] font-medium text-[var(--ink-secondary)] uppercase">
                      {fiatCurrency}
                    </span>
                    {asset && effectiveTokenQty !== null && (
                      <span className="text-[13.5px] font-medium text-[var(--ink-secondary)] tabular-nums">
                        ({formatTokenAmount(effectiveTokenQty, asset.symbol)})
                      </span>
                    )}
                  </div>

                  {/* Jupiter Real Cash-Out Today Strip */}
                  <div className="mt-2.5">
                    {loading && cashoutPct === null ? (
                      <div className="h-5 w-60 rounded bg-[var(--bg-linen-tray)] animate-pulse" />
                    ) : scaledCashoutUsd !== null && cashoutPct !== null ? (
                      <div
                        className="inline-flex items-center gap-1.5 text-[13px] leading-[1.4]"
                        style={{
                          color: isCashoutHealthy
                            ? "var(--seal-emerald)"
                            : isCashoutCaution
                              ? "var(--seal-amber-ink)"
                              : "var(--seal-crimson-ink)",
                        }}
                      >
                        {isCashoutHealthy ? (
                          <CheckCircle2 size={15} strokeWidth={1.7} className="shrink-0" />
                        ) : isCashoutCaution ? (
                          <AlertTriangle size={15} strokeWidth={1.7} className="shrink-0" />
                        ) : (
                          <ShieldAlert size={15} strokeWidth={1.7} className="shrink-0" />
                        )}
                        <span className="tabular-nums font-medium">
                          Real cash-out today: ~
                          {formatFiat(
                            convertUsdToFiat(
                              scaledCashoutUsd,
                              fiatCurrency,
                              fiatRates
                            ),
                            fiatCurrency
                          )}{" "}
                          in {cashoutOutputSymbol} ({cashoutPct.toFixed(1)}%) via Jupiter
                          {!isCashoutHealthy && !isCashoutCaution
                            ? " (thin market)"
                            : ""}
                        </span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 text-[13px] text-[var(--seal-crimson-ink)] font-medium">
                        <ShieldAlert size={15} strokeWidth={1.7} className="shrink-0" />
                        <span>
                          No reliable Jupiter cash-out quote available right now
                        </span>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Zone 3: Personal Warm Note */}
            <div
              className={`relative z-10 pl-3.5 py-0.5 ${compact ? "mt-3.5" : "mt-5"}`}
              style={{
                borderLeft:
                  "2px solid color-mix(in srgb, var(--occ-trim) 42%, transparent)",
              }}
            >
              <p
                className={`font-serif leading-[1.48] text-[var(--ink-primary)] max-w-[42ch] ${
                  compact ? "text-[17.5px] sm:text-[18.5px]" : "text-[18px] sm:text-[20px]"
                }`}
              >
                {safeMessage}
              </p>
              <p className="mt-1 text-[13px] font-medium text-[var(--ink-secondary)]">
                With warmth, {safeFromName}
              </p>
            </div>

            {/* Zone 4: Live Historical Journey Sparkline Story */}
            <div className={`relative z-10 ${compact ? "mt-3.5" : "mt-5"}`}>
              <HistoricalSparkline
                history={evaluation?.history}
                symbol={asset?.symbol || "this token"}
                fiatCurrency={fiatCurrency}
                fiatRates={fiatRates}
                giftAmountUsd={liveUsdValue}
                loading={loading && !evaluation}
              />
            </div>

            {/* Zone 5: Contextual Action Row & Mandatory Attribution */}
            {cardActions && (
              <div
                className={`relative z-10 border-t border-[var(--border-subtle)] ${
                  compact ? "mt-3.5 pt-3" : "mt-5 pt-4"
                }`}
              >
                {cardActions}
              </div>
            )}

            <div
              className={`relative z-10 border-t border-[var(--border-subtle)]/80 flex flex-wrap items-center justify-between gap-2 text-[11.5px] leading-[1.45] text-[var(--ink-muted)] ${
                compact ? "mt-3 pt-2.5" : "mt-4 pt-3"
              }`}
            >
              <p>
                Live prices &amp; safety data by{" "}
                <a
                  href="https://www.coingecko.com/en/api/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
                >
                  CoinGecko API
                </a>{" "}
                and{" "}
                <a
                  href="https://www.geckoterminal.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
                >
                  GeckoTerminal
                </a>
                . Gift-Safe Seal is computed by Sunwrap.
              </p>
              <button
                type="button"
                onClick={handleReseal}
                className="inline-flex items-center gap-1 font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw size={12} strokeWidth={1.6} />
                <span>Re-seal envelope</span>
              </button>
            </div>
          </article>

          {/* Subtle folded envelope base peek underneath lifted card */}
          <div
            className="mx-3 h-2.5 rounded-b-[6px] border-x border-b border-[var(--border-paper)] opacity-75"
            style={{ backgroundColor: "var(--occ-envelope-bg)" }}
            aria-hidden="true"
          />
        </div>
      )}
    </div>
  );
}
