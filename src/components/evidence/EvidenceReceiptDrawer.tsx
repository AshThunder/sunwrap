"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Info,
  Lock,
  ShieldAlert,
  Unlock,
  X,
  XCircle,
} from "lucide-react";
import {
  cleanCopy,
  convertUsdToFiat,
  formatCompactUsd,
  formatFiat,
  formatInteger,
  formatPoolAge,
  truncateAddress,
} from "@/lib/format";
import {
  SUNWRAP_RUBRIC_DISCLAIMER,
  type ApiTier,
  type FiatCurrency,
  type HoldersTrendPoint,
  type TokenEvaluationResponse,
} from "@/lib/types";
import { getVerdictStyle, WaxSealMedallion } from "./../envelope/WaxSealBadge";

interface EvidenceReceiptDrawerProps {
  open: boolean;
  onClose: () => void;
  evaluation: TokenEvaluationResponse | null;
  amountUsd: number;
  fiatCurrency: FiatCurrency;
  fiatRates: Partial<Record<FiatCurrency, number>>;
}

function getTierBadgeLabel(tier: ApiTier): string {
  switch (tier) {
    case "pro":
      return "CoinGecko Analyst Pro Live";
    case "demo":
      return "CoinGecko Demo Live";
    default:
      return "CoinGecko Public Live";
  }
}

function HolderTrendMiniChart({ points }: { points: HoldersTrendPoint[] }) {
  if (points.length < 2) return null;
  const counts = points.map((p) => p.holders);
  const minVal = Math.min(...counts);
  const maxVal = Math.max(...counts);
  const range = maxVal - minVal || 1;
  const w = 180;
  const h = 36;
  const pad = 4;

  const coords = points.map((pt, idx) => {
    const x = pad + (idx / (points.length - 1)) * (w - pad * 2);
    const y = pad + (1 - (pt.holders - minVal) / range) * (h - pad * 2);
    return { x, y };
  });

  const path = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const last = coords[coords.length - 1];
  const rising = counts[counts.length - 1] >= counts[0];
  const stroke = rising ? "#176B4B" : "#B8422A";

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path
        d={path}
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="2.5" fill={stroke} />
    </svg>
  );
}

export function EvidenceReceiptDrawer({
  open,
  onClose,
  evaluation,
  amountUsd,
  fiatCurrency,
  fiatRates,
}: EvidenceReceiptDrawerProps) {
  const [copiedMint, setCopiedMint] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open || !evaluation) return null;

  const { asset, seal, meta } = evaluation;
  const verdictStyle = getVerdictStyle(seal.verdict);

  const handleCopyMint = async () => {
    try {
      await navigator.clipboard.writeText(asset.mint);
      setCopiedMint(true);
      window.setTimeout(() => setCopiedMint(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const gtRows: { label: string; score: number | null }[] = [
    { label: "Pool", score: seal.gtScoreDetails?.pool ?? null },
    { label: "Transactions", score: seal.gtScoreDetails?.transaction ?? null },
    { label: "Creation", score: seal.gtScoreDetails?.creation ?? null },
    { label: "Token Info", score: seal.gtScoreDetails?.info ?? null },
    { label: "Holders", score: seal.gtScoreDetails?.holders ?? null },
  ];

  // Use authoritative live holder distribution bands from GeckoTerminal (zero synthetic splits!)
  const dist = seal.holderDistribution ?? null;
  const rawTop10 = dist?.top10 ?? seal.top10Percent;
  const top10 =
    typeof rawTop10 === "number" && Number.isFinite(rawTop10)
      ? Math.max(0, Math.min(100, rawTop10))
      : null;
  const devPct =
    typeof seal.devHoldingPercent === "number" &&
    Number.isFinite(seal.devHoldingPercent)
      ? Math.max(0, Math.min(100, seal.devHoldingPercent))
      : null;

  const hasFullFourBands =
    top10 !== null &&
    dist !== null &&
    typeof dist.top11to20 === "number" &&
    Number.isFinite(dist.top11to20) &&
    typeof dist.top21to40 === "number" &&
    Number.isFinite(dist.top21to40);

  const band11to20 = hasFullFourBands
    ? Math.max(0, Math.min(100, dist.top11to20!))
    : null;
  const band21to40 = hasFullFourBands
    ? Math.max(0, Math.min(100, dist.top21to40!))
    : null;
  const bandRest =
    top10 !== null
      ? hasFullFourBands
        ? typeof dist.rest === "number" && Number.isFinite(dist.rest)
          ? Math.max(0, Math.min(100, dist.rest))
          : Math.max(
              0,
              Math.round((100 - top10 - (band11to20 ?? 0) - (band21to40 ?? 0)) * 10) /
                10
            )
        : Math.max(0, Math.round((100 - top10) * 10) / 10)
      : null;

  const isRegulatedIssuer =
    asset.isRwa || asset.symbol.toUpperCase() === "USDC";

  const geckoTerminalUrl = asset.poolAddress
    ? `https://www.geckoterminal.com/solana/pools/${asset.poolAddress}`
    : `https://www.geckoterminal.com/solana/tokens/${asset.mint}`;
  const solscanUrl = `https://solscan.io/token/${asset.mint}`;

  const cashoutUsd =
    seal.realCashoutUsd ?? evaluation.cashoutQuote?.outUsdValue ?? null;
  const cashoutPct = seal.cashoutEfficiencyPct;
  const cashoutSymbol =
    asset.symbol.toUpperCase() === "USDC" ? "SOL" : "USDC";

  const hasProExtras =
    Boolean(seal.proExtras?.topHolders?.length) ||
    Boolean(seal.proExtras?.holdersTrend?.length);

  return (
    <div
      className="fixed inset-0 z-[55] flex items-end md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-receipt-title"
    >
      {/* Warm translucent backdrop */}
      <div
        className="sunwrap-drawer-backdrop fixed inset-0 bg-[#231B15]/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Archival Cotton-Paper Receipt Sheet / Drawer */}
      <aside
        className="sunwrap-drawer-panel relative z-10 w-full md:max-w-[448px] max-h-[88dvh] md:max-h-none md:h-[100dvh] rounded-t-[16px] md:rounded-none bg-[var(--surface-receipt)] text-[var(--ink-primary)] flex flex-col overflow-hidden"
        style={{ boxShadow: "var(--shadow-drawer)" }}
      >
        {/* Mobile grab handle */}
        <div
          className="md:hidden flex justify-center pt-2.5 pb-1 bg-[var(--surface-receipt)]"
          aria-hidden="true"
        >
          <span className="h-1 w-10 rounded-full bg-[var(--border-paper)]" />
        </div>

        {/* Serrated archival receipt top edge (6px subtle SVG strip) */}
        <div className="w-full h-[6px] overflow-hidden shrink-0" aria-hidden="true">
          <svg
            viewBox="0 0 440 6"
            preserveAspectRatio="none"
            className="w-full h-full"
          >
            <pattern
              id="receipt-serration"
              width="12"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <polygon points="0,6 6,0 12,6" fill="#E5DCCB" fillOpacity="0.65" />
            </pattern>
            <rect width="440" height="6" fill="url(#receipt-serration)" />
          </svg>
        </div>

        {/* SECTION 1: Sticky Drawer Header */}
        <header className="sticky top-0 z-20 bg-[var(--surface-receipt)]/95 backdrop-blur-xs border-b border-dashed border-[var(--border-paper)] px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="evidence-receipt-title"
              className="font-serif text-[22px] font-semibold leading-[1.18] text-[var(--ink-primary)]"
            >
              CoinGecko Evidence Receipt
            </h2>
            <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--seal-emerald-bg)] border border-[var(--seal-emerald)]/25 px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--seal-emerald)]">
              {/* The single live status dot in Sunwrap */}
              <span
                className="h-1.5 w-1.5 rounded-full bg-[var(--seal-emerald)]"
                aria-hidden="true"
              />
              <span>{getTierBadgeLabel(meta.tier)}</span>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close evidence receipt"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-secondary)] hover:bg-[var(--bg-linen-tray)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
          >
            <X size={20} strokeWidth={1.5} />
          </button>
        </header>

        {/* Scrollable Archival Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {/* SECTION 2: Verdict & Mandatory KIT.md Rule #6 Disclosure Box */}
          <section className="space-y-3.5 pb-5 border-b border-dashed border-[var(--border-paper)]">
            <div className="flex items-start gap-3">
              <WaxSealMedallion verdict={seal.verdict} size={42} />
              <div className="min-w-0 flex-1">
                <p
                  className="text-[15px] font-bold leading-[1.25]"
                  style={{ color: verdictStyle.pillInk }}
                >
                  {verdictStyle.label}
                </p>
                <p className="text-[14px] font-semibold text-[var(--ink-primary)] mt-0.5 truncate">
                  {asset.name} ({asset.symbol})
                </p>
                <button
                  type="button"
                  onClick={handleCopyMint}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-linen)] border border-[var(--border-subtle)] px-2 py-0.5 font-mono text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  title={`Copy Solana mint address ${asset.mint}`}
                >
                  <span>Solana Mint: {truncateAddress(asset.mint, 6, 4)}</span>
                  {copiedMint ? (
                    <Check
                      size={12}
                      strokeWidth={1.6}
                      className="text-[var(--seal-emerald)]"
                    />
                  ) : (
                    <Copy size={12} strokeWidth={1.5} />
                  )}
                </button>
              </div>
            </div>

            <p className="text-[13.5px] leading-[1.5] text-[var(--ink-secondary)]">
              {cleanCopy(seal.summary || seal.headline)}
            </p>

            {/* Plain-English Checks */}
            {seal.friendlyChecks.length > 0 && (
              <ul className="space-y-2">
                {seal.friendlyChecks.map((check) => (
                  <li
                    key={check.id}
                    className="flex items-start gap-2.5 text-[13px] leading-[1.45]"
                  >
                    {check.status === "pass" && (
                      <CheckCircle2
                        size={16}
                        strokeWidth={1.6}
                        className="text-[var(--seal-emerald)] shrink-0 mt-0.5"
                      />
                    )}
                    {check.status === "warn" && (
                      <AlertCircle
                        size={16}
                        strokeWidth={1.6}
                        className="text-[var(--seal-amber-ink)] shrink-0 mt-0.5"
                      />
                    )}
                    {check.status === "fail" && (
                      <XCircle
                        size={16}
                        strokeWidth={1.6}
                        className="text-[var(--seal-crimson-ink)] shrink-0 mt-0.5"
                      />
                    )}
                    {check.status === "info" && (
                      <Info
                        size={16}
                        strokeWidth={1.6}
                        className="text-[var(--ink-secondary)] shrink-0 mt-0.5"
                      />
                    )}
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {cleanCopy(check.label)}:
                      </span>{" "}
                      <span className="text-[var(--ink-secondary)]">
                        {cleanCopy(check.plainEnglish)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* Mandatory KIT.md Rule #6 Custom-Rubric Disclosure */}
            <div className="rounded-[8px] bg-[var(--bg-linen)] border border-[var(--border-subtle)] p-3 text-[12px] leading-[1.5] text-[var(--ink-secondary)]">
              <strong className="font-semibold text-[var(--ink-primary)]">
                Independent rubric notice:
              </strong>{" "}
              {cleanCopy(seal.rubricDisclaimer || SUNWRAP_RUBRIC_DISCLAIMER)}
            </div>
          </section>

          {/* SECTION 3: Real Cash-Out & Pool Depth (2x2 Metric Grid) */}
          <section className="space-y-3 pb-5 border-b border-dashed border-[var(--border-paper)]">
            <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Real Cash-Out &amp; Pool Depth
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[8px] bg-[var(--bg-linen)]/75 px-3 py-2.5">
                <p className="text-[11.5px] text-[var(--ink-muted)]">
                  Gift Value (CoinGecko)
                </p>
                <p className="font-mono text-[13.5px] font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5">
                  {formatFiat(
                    convertUsdToFiat(amountUsd, fiatCurrency, fiatRates),
                    fiatCurrency,
                    { includeCode: true }
                  )}
                </p>
                {fiatCurrency !== "usd" && (
                  <p className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                    ${amountUsd.toFixed(2)} USD
                  </p>
                )}
              </div>

              <div className="rounded-[8px] bg-[var(--bg-linen)]/75 px-3 py-2.5">
                <p className="text-[11.5px] text-[var(--ink-muted)]">
                  Cash-Out Today (Jupiter)
                </p>
                <p
                  className="font-mono text-[13.5px] font-semibold tabular-nums mt-0.5"
                  style={{
                    color:
                      cashoutPct !== null && cashoutPct >= 96
                        ? "var(--seal-emerald)"
                        : cashoutPct !== null && cashoutPct >= 92
                          ? "var(--seal-amber-ink)"
                          : "var(--seal-crimson-ink)",
                  }}
                >
                  {cashoutUsd !== null
                    ? `$${cashoutUsd.toFixed(2)} ${cashoutSymbol}`
                    : "No quote"}
                </p>
                <p className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                  {cashoutPct !== null
                    ? `${cashoutPct.toFixed(1)}% exit efficiency`
                    : "Exit unavailable"}
                </p>
              </div>

              <div className="rounded-[8px] bg-[var(--bg-linen)]/75 px-3 py-2.5">
                <p className="text-[11.5px] text-[var(--ink-muted)]">
                  Pool Liquidity
                </p>
                <p className="font-mono text-[13.5px] font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5">
                  {formatCompactUsd(seal.poolLiquidityUsd ?? asset.liquidityUsd)}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)] truncate">
                  {asset.dexName ? `DEX: ${asset.dexName}` : "Solana DEX pool"}
                </p>
              </div>

              <div className="rounded-[8px] bg-[var(--bg-linen)]/75 px-3 py-2.5">
                <p className="text-[11.5px] text-[var(--ink-muted)]">
                  24h Activity
                </p>
                <p className="font-mono text-[13.5px] font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5">
                  {formatCompactUsd(seal.volume24hUsd ?? asset.volume24hUsd)} vol
                </p>
                <p className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                  {seal.uniqueTraders24h !== null
                    ? `${formatInteger(seal.uniqueTraders24h)} traders`
                    : "Traders N/A"}{" "}
                  · Age {formatPoolAge(seal.poolAgeDays)}
                </p>
              </div>
            </div>
          </section>

          {/* SECTION 4: GeckoTerminal Trust Score (5-Bar Hairline Breakdown) */}
          <section className="space-y-3 pb-5 border-b border-dashed border-[var(--border-paper)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                GeckoTerminal Trust Score
              </h3>
              {seal.gtScore !== null && (
                <span className="font-mono text-[13.5px] font-semibold text-[var(--ink-primary)] tabular-nums">
                  {seal.gtScore.toFixed(1)} / 100
                </span>
              )}
            </div>

            {seal.gtScore === null ? (
              <p className="text-[13px] leading-[1.5] text-[var(--seal-amber-ink)] bg-[var(--seal-amber-bg)] border border-[var(--seal-amber-wax)]/50 rounded-[8px] px-3 py-2">
                Too new for a GeckoTerminal Trust Score yet (treated with caution).
              </p>
            ) : (
              <div className="space-y-2.5">
                {gtRows.map((row) => {
                  const pct =
                    row.score !== null && Number.isFinite(row.score)
                      ? Math.max(0, Math.min(100, row.score))
                      : null;
                  const barColor =
                    pct === null
                      ? "var(--border-paper)"
                      : pct >= 75
                        ? "var(--seal-emerald)"
                        : pct >= 45
                          ? "var(--seal-amber-wax)"
                          : "var(--seal-crimson-wax)";

                  return (
                    <div
                      key={row.label}
                      className="flex items-center gap-3 text-[12.5px]"
                    >
                      <span className="w-24 shrink-0 text-[var(--ink-secondary)]">
                        {row.label}
                      </span>
                      <div className="relative flex-1 h-3 flex items-end">
                        <div className="w-full border-b border-dotted border-[var(--border-input)]/70" />
                        {pct !== null && (
                          <div
                            className="absolute left-0 bottom-[1px] h-[4px] rounded-[1px]"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        )}
                      </div>
                      <span className="w-10 text-right font-mono text-[12px] font-medium text-[var(--ink-primary)] tabular-nums shrink-0">
                        {pct !== null ? pct.toFixed(0) : "N/A"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* SECTION 5: Ownership Spread & Contract Locks + Optional Pro Enrichment */}
          <section className="space-y-4 pb-5 border-b border-dashed border-[var(--border-paper)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Ownership Spread &amp; Contract Locks
              </h3>
              {seal.holderCount !== null && (
                <span className="font-mono text-[12px] font-medium text-[var(--ink-secondary)] tabular-nums">
                  {formatInteger(seal.holderCount)} holders
                </span>
              )}
            </div>

            {/* Holder Concentration Bar (4 real bands when GT provides them, else honest 2-segment bar) */}
            {top10 !== null ? (
              <div className="space-y-2">
                <div
                  className="flex h-[8px] w-full overflow-hidden rounded-[2px] bg-[var(--bg-linen-tray)] gap-[1px]"
                  role="img"
                  aria-label={`Top 10 holders own ${top10.toFixed(1)}% of supply`}
                >
                  <div
                    style={{
                      width: `${top10}%`,
                      backgroundColor:
                        top10 > 50 && !isRegulatedIssuer ? "#B8422A" : "#54473D",
                    }}
                  />
                  {band11to20 !== null && band11to20 > 0 && (
                    <div
                      style={{
                        width: `${band11to20}%`,
                        backgroundColor: "#8E7D67",
                      }}
                    />
                  )}
                  {band21to40 !== null && band21to40 > 0 && (
                    <div
                      style={{
                        width: `${band21to40}%`,
                        backgroundColor: "#B5A791",
                      }}
                    />
                  )}
                  {bandRest !== null && bandRest > 0 && (
                    <div
                      style={{
                        width: `${bandRest}%`,
                        backgroundColor: "#176B4B",
                      }}
                    />
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 font-mono text-[11.5px] text-[var(--ink-secondary)] tabular-nums">
                  <span>Top 10: {top10.toFixed(1)}%</span>
                  {band11to20 !== null && (
                    <span>11-20: {band11to20.toFixed(1)}%</span>
                  )}
                  {band21to40 !== null && (
                    <span>21-40: {band21to40.toFixed(1)}%</span>
                  )}
                  {devPct !== null && <span>Dev: {devPct.toFixed(1)}%</span>}
                  {bandRest !== null && (
                    <span>
                      {hasFullFourBands ? "Rest" : "Other wallets"}:{" "}
                      {bandRest.toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[12.5px] text-[var(--ink-muted)]">
                Holder distribution is not reported for this token yet.
              </p>
            )}

            {/* Contract Lock Badges (2-up grid) */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)] p-2.5">
                <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                  Mint Authority
                </p>
                {seal.mintAuthorityRevoked === true ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--seal-emerald)]">
                    <Lock size={13} strokeWidth={1.6} />
                    <span>Locked (no new supply)</span>
                  </p>
                ) : isRegulatedIssuer ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-secondary)]">
                    <Info size={13} strokeWidth={1.6} />
                    <span>Regulated issuer</span>
                  </p>
                ) : seal.mintAuthorityRevoked === false ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--seal-crimson-ink)]">
                    <Unlock size={13} strokeWidth={1.6} />
                    <span>Open (can mint)</span>
                  </p>
                ) : (
                  <p className="mt-1 text-[12px] font-medium text-[var(--ink-muted)]">
                    Not reported
                  </p>
                )}
              </div>

              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)] p-2.5">
                <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                  Freeze Authority
                </p>
                {seal.freezeAuthorityRevoked === true ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--seal-emerald)]">
                    <Lock size={13} strokeWidth={1.6} />
                    <span>Disabled (safe)</span>
                  </p>
                ) : isRegulatedIssuer ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ink-secondary)]">
                    <Info size={13} strokeWidth={1.6} />
                    <span>Regulated issuer</span>
                  </p>
                ) : seal.freezeAuthorityRevoked === false ? (
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--seal-crimson-ink)]">
                    <ShieldAlert size={13} strokeWidth={1.6} />
                    <span>Active (can freeze)</span>
                  </p>
                ) : (
                  <p className="mt-1 text-[12px] font-medium text-[var(--ink-muted)]">
                    Not reported
                  </p>
                )}
              </div>
            </div>

            {/* Launchpad Graduation Row (only when non-null) */}
            {seal.launchpadGraduated !== null && (
              <div className="flex items-center justify-between rounded-[8px] bg-[var(--bg-linen)] px-3 py-2 text-[12.5px]">
                <span className="text-[var(--ink-secondary)]">
                  Launchpad status
                </span>
                <span
                  className="font-semibold"
                  style={{
                    color: seal.launchpadGraduated
                      ? "var(--seal-emerald)"
                      : "var(--seal-amber-ink)",
                  }}
                >
                  {seal.launchpadGraduated
                    ? "Graduated to open DEX"
                    : "Still on bonding curve"}
                </span>
              </div>
            )}

            {/* Analyst+ Enrichment Block (only rendered when proExtras exists) */}
            {hasProExtras && (
              <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-linen)]/60 p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--seal-emerald)]">
                    Data unlocked via CoinGecko Analyst API
                  </span>
                </div>

                {seal.proExtras?.holdersTrend &&
                  seal.proExtras.holdersTrend.length >= 2 && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[12px] text-[var(--ink-secondary)]">
                        Holder trend
                      </span>
                      <HolderTrendMiniChart
                        points={seal.proExtras.holdersTrend}
                      />
                    </div>
                  )}

                {seal.proExtras?.topHolders &&
                  seal.proExtras.topHolders.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11.5px] font-medium text-[var(--ink-muted)]">
                        Top individual holders
                      </p>
                      <div className="space-y-1">
                        {seal.proExtras.topHolders.slice(0, 5).map((holder) => (
                          <div
                            key={`${holder.rank}-${holder.address}`}
                            className="flex items-center justify-between font-mono text-[11.5px] text-[var(--ink-secondary)]"
                          >
                            <span className="truncate pr-2">
                              #{holder.rank}{" "}
                              {holder.label || truncateAddress(holder.address)}
                            </span>
                            <span className="tabular-nums font-semibold text-[var(--ink-primary)] shrink-0">
                              {holder.percentage.toFixed(2)}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            )}
          </section>

          {/* SECTION 6: Data Provenance Ledger & External Verification Footer */}
          <section className="space-y-4">
            <details className="group rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)]">
              <summary className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[13px] font-semibold text-[var(--ink-primary)] cursor-pointer list-none select-none">
                <span>
                  Inspect raw CoinGecko endpoints ({seal.evidence.length} sources)
                </span>
                <ChevronDown
                  size={16}
                  strokeWidth={1.5}
                  className="text-[var(--ink-muted)] transition-transform group-open:rotate-180"
                />
              </summary>

              <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-dashed border-[var(--border-subtle)]">
                {seal.evidence.map((item, idx) => (
                  <div
                    key={`${item.endpoint}-${item.fieldPath}-${idx}`}
                    className="rounded-[6px] bg-[var(--bg-linen)]/75 p-2.5 space-y-1"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[var(--ink-primary)]">
                        {cleanCopy(item.label)}
                      </span>
                      <span className="font-mono text-[12px] font-semibold text-[var(--ink-primary)] tabular-nums shrink-0">
                        {cleanCopy(item.rawValue)}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-[var(--ink-secondary)]">
                      {cleanCopy(item.plainEnglish)}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--ink-muted)] break-all">
                      {item.endpoint} · {item.fieldPath}
                    </p>
                    {item.externalUrl && (
                      <a
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--wax-terracotta)] hover:underline"
                      >
                        <span>Verify source</span>
                        <ExternalLink size={11} strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </details>

            {/* Direct External Verification Links */}
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={geckoTerminalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-linen-tray)] transition-colors whitespace-nowrap"
              >
                <span>GeckoTerminal</span>
                <ExternalLink size={13} strokeWidth={1.5} />
              </a>
              <a
                href={solscanUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-linen-tray)] transition-colors whitespace-nowrap"
              >
                <span>Solscan</span>
                <ExternalLink size={13} strokeWidth={1.5} />
              </a>
            </div>

            {/* Mandatory Attribution Footer */}
            <p className="text-[11.5px] leading-[1.5] text-[var(--ink-muted)] pt-2">
              <a
                href="https://www.coingecko.com/en/api/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
              >
                Market &amp; RWA data powered by CoinGecko API
              </a>
              .{" "}
              <a
                href="https://www.geckoterminal.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
              >
                On-chain DEX data provided by GeckoTerminal
              </a>
              . Cash-out quote via{" "}
              <a
                href="https://jup.ag"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
              >
                Jupiter
              </a>
              .
            </p>
          </section>
        </div>
      </aside>
    </div>
  );
}
