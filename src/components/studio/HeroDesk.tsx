"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ExternalLink,
  ShieldAlert,
} from "lucide-react";
import {
  GiftEnvelope,
  type GiftEnvelopeHandle,
} from "@/components/envelope/GiftEnvelope";
import { useFiatCurrency } from "@/components/layout/FiatCurrencyContext";
import { HERO_GIFT_PRESETS, type HeroGiftPreset } from "@/lib/curated-gifts";
import { cleanCopy } from "@/lib/format";
import { buildEnvelopeUrl } from "@/lib/solana-envelope";
import type { EnvelopeOccasion, TokenEvaluationResponse } from "@/lib/types";

interface HeroDeskProps {
  onOpenReceipt: (
    evaluation: TokenEvaluationResponse,
    amountUsd: number
  ) => void;
  onWrapLikeThis: (preset: {
    mint: string;
    occasion: EnvelopeOccasion;
    amountUsd: number;
    evaluation?: TokenEvaluationResponse | null;
  }) => void;
}

export function HeroDesk({ onOpenReceipt, onWrapLikeThis }: HeroDeskProps) {
  const { currency, rates } = useFiatCurrency();
  const [activePresetId, setActivePresetId] = useState<string>(
    HERO_GIFT_PRESETS[0].id
  );
  const [evaluations, setEvaluations] = useState<
    Record<string, TokenEvaluationResponse>
  >({});
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [errorMap, setErrorMap] = useState<Record<string, string | null>>({});
  const [isUnwrapped, setIsUnwrapped] = useState<boolean>(false);
  const envelopeRef = useRef<GiftEnvelopeHandle | null>(null);
  const inFlightRef = useRef<Set<string>>(new Set());

  const activePreset: HeroGiftPreset =
    HERO_GIFT_PRESETS.find((p) => p.id === activePresetId) ??
    HERO_GIFT_PRESETS[0];

  const loadPresetEvaluation = useCallback(
    async (preset: HeroGiftPreset, force = false) => {
      if (!force && inFlightRef.current.has(preset.id)) return;
      inFlightRef.current.add(preset.id);

      setLoadingMap((prev) => ({ ...prev, [preset.id]: true }));
      setErrorMap((prev) => ({ ...prev, [preset.id]: null }));

      try {
        const params = new URLSearchParams({
          mint: preset.mint,
          amountUsd: String(preset.fiatAmount),
        });
        const res = await fetch(`/api/cg/evaluate?${params.toString()}`);
        if (!res.ok) {
          throw new Error(`Evaluation request returned ${res.status}`);
        }
        const data = (await res.json()) as TokenEvaluationResponse;
        setEvaluations((prev) => ({ ...prev, [preset.id]: data }));
      } catch (err) {
        setErrorMap((prev) => ({
          ...prev,
          [preset.id]:
            err instanceof Error
              ? err.message
              : "Could not load live CoinGecko market data.",
        }));
      } finally {
        inFlightRef.current.delete(preset.id);
        setLoadingMap((prev) => ({ ...prev, [preset.id]: false }));
      }
    },
    []
  );

  // Hydrate initial active preset immediately on mount
  useEffect(() => {
    if (!evaluations[activePreset.id]) {
      void loadPresetEvaluation(activePreset);
    }
  }, [activePreset, evaluations, loadPresetEvaluation]);

  const activeEvaluation = evaluations[activePreset.id] ?? null;
  const isLoading =
    Boolean(loadingMap[activePreset.id]) ||
    (!activeEvaluation && !errorMap[activePreset.id]);
  const activeError = errorMap[activePreset.id] ?? null;

  const handleSelectPreset = (preset: HeroGiftPreset) => {
    setActivePresetId(preset.id);
    if (!evaluations[preset.id]) {
      void loadPresetEvaluation(preset);
    }
  };

  const handleToggleSample = () => {
    if (isUnwrapped) {
      envelopeRef.current?.reseal();
      setIsUnwrapped(false);
    } else {
      envelopeRef.current?.unwrap();
    }
  };

  const previewHref = (() => {
    const mint = activeEvaluation?.asset?.mint || (
      activePreset.mint === "LIVE_RISKY_NEW_POOL"
        ? "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re"
        : activePreset.mint
    );
    const fullUrl = buildEnvelopeUrl(
      "https://sunwrap.local",
      {
        id: `preview-${activePreset.id}`,
        occasion: activePreset.occasion,
        toName: activePreset.toName,
        fromName: activePreset.fromName,
        message: cleanCopy(activePreset.message),
        mint,
        symbol: activeEvaluation?.asset?.symbol || activePreset.badge,
        decimals: activeEvaluation?.asset?.decimals ?? 6,
        fiatCurrency: currency,
        fiatAmount: activePreset.fiatAmount,
        mode: "preview",
        createdAt: "",
      }
    );
    return fullUrl.replace("https://sunwrap.local", "");
  })();

  return (
    <section
      id="preview"
      className="max-w-[1240px] mx-auto px-5 sm:px-8 py-8 lg:py-10 lg:min-h-[calc(100dvh-64px)] lg:flex lg:items-center"
    >
      <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Column (5 cols, strictly 4 text/action elements max!) */}
        <div className="lg:col-span-5 space-y-5">
          {/* The ONLY eyebrow on / */}
          <p className="text-[11.5px] sm:text-[12px] font-semibold uppercase tracking-[0.12em] text-[var(--wax-terracotta)]">
            Solana gifting, verified live
          </p>

          <h1 className="font-serif text-[38px] sm:text-[46px] lg:text-[54px] font-semibold leading-[1.12] tracking-[-0.025em] text-[var(--ink-primary)]">
            Wrap Solana&apos;s long tail,{" "}
            <em className="italic font-medium inline-block pb-1">safely.</em>
          </h1>

          <p className="text-[15.5px] sm:text-[16px] leading-[1.6] text-[var(--ink-secondary)] max-w-[44ch]">
            Gift tokenized gold, stocks, or Solana favorites in a sealed card
            with live safety checks and one-tap cash-out.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href="#wrap"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--wax-terracotta)] hover:bg-[var(--wax-terracotta-hover)] text-[var(--ink-on-accent)] px-6 py-3 min-h-[44px] text-[14px] font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.98] shadow-[var(--shadow-paper-sm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
            >
              <span>Wrap a gift</span>
              <ArrowDownRight size={16} strokeWidth={1.6} />
            </a>

            <button
              type="button"
              onClick={handleToggleSample}
              className="inline-flex items-center justify-center rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] text-[var(--ink-primary)] px-5 py-3 min-h-[44px] text-[14px] font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
            >
              {isUnwrapped ? "Re-seal sample" : "Open sample gift"}
            </button>
          </div>
        </div>

        {/* Right Column (7 cols, Interactive Sunlit Desk Tray) */}
        <div className="lg:col-span-7">
          <div className="rounded-[16px] bg-[var(--bg-linen-tray)]/75 border border-[var(--border-subtle)] p-4 sm:p-6 shadow-[var(--shadow-paper-sm)]">
            <GiftEnvelope
              ref={envelopeRef}
              occasion={activePreset.occasion}
              toName={activePreset.toName}
              fromName={activePreset.fromName}
              message={activePreset.message}
              amountUsd={activePreset.fiatAmount}
              fiatCurrency={currency}
              fiatRates={rates}
              evaluation={activeEvaluation}
              loading={isLoading}
              error={activeError}
              onRetry={() => void loadPresetEvaluation(activePreset, true)}
              unwrapped={isUnwrapped}
              onUnwrappedChange={setIsUnwrapped}
              onInspectReceipt={
                activeEvaluation
                  ? () => onOpenReceipt(activeEvaluation, activePreset.fiatAmount)
                  : undefined
              }
              compact
              sealedHint={
                activePreset.mint === "LIVE_RISKY_NEW_POOL"
                  ? "Live safety check on a freshly launched Solana pool. Tap the wax seal to inspect."
                  : "Live CoinGecko & Jupiter sample. Tap the wax seal to unwrap."
              }
              cardActions={
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const resolvedMint =
                        activeEvaluation?.asset?.mint ||
                        (activePreset.mint === "LIVE_RISKY_NEW_POOL"
                          ? "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re"
                          : activePreset.mint);
                      onWrapLikeThis({
                        mint: resolvedMint,
                        occasion: activePreset.occasion,
                        amountUsd: activePreset.fiatAmount,
                        evaluation: activeEvaluation,
                      });
                    }}
                    className="inline-flex items-center justify-center rounded-full bg-[var(--wax-terracotta)] hover:bg-[var(--wax-terracotta-hover)] text-[var(--ink-on-accent)] px-4 py-2 min-h-[38px] text-[13px] font-semibold whitespace-nowrap transition-all active:scale-[0.98] cursor-pointer"
                  >
                    Wrap Your Own Gift
                  </button>

                  <Link
                    href={previewHref}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] text-[var(--ink-primary)] px-4 py-2 min-h-[38px] text-[13px] font-semibold whitespace-nowrap transition-colors"
                  >
                    <span>Open Full Unwrap Link</span>
                    <ExternalLink size={13} strokeWidth={1.5} />
                  </Link>
                </div>
              }
            />

            {/* 4-Gift Live Switcher Strip */}
            <div className="mt-4 pt-4 border-t border-[var(--border-subtle)]/90">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-[12px] font-medium text-[var(--ink-muted)] shrink-0">
                  Try a live envelope:
                </span>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                  {HERO_GIFT_PRESETS.map((preset) => {
                    const isActive = preset.id === activePreset.id;
                    const isRisky = preset.mint === "LIVE_RISKY_NEW_POOL";
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 min-h-[36px] text-[12.5px] font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)] ${
                          isRisky
                            ? isActive
                              ? "bg-[var(--seal-crimson-wax)] text-[var(--seal-crimson-stamp)] border border-[var(--seal-crimson-rim)]"
                              : "bg-[var(--surface-parchment)] text-[var(--seal-crimson-ink)] border border-[var(--seal-crimson-wax)]/45 hover:bg-[var(--seal-crimson-bg)]"
                            : isActive
                              ? "bg-[var(--ink-primary)] text-[var(--ink-on-accent)] border border-[var(--ink-primary)]"
                              : "bg-[var(--surface-parchment)] text-[var(--ink-primary)] border border-[var(--border-paper)] hover:border-[var(--border-input)] hover:bg-[var(--bg-linen)]"
                        }`}
                      >
                        {isRisky && <ShieldAlert size={13} strokeWidth={1.6} />}
                        <span>{preset.label}</span>
                        {!isRisky && (
                          <span
                            className={`text-[11px] font-medium ${
                              isActive ? "opacity-80" : "text-[var(--ink-muted)]"
                            }`}
                          >
                            {preset.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
