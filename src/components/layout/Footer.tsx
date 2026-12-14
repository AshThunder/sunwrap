import { SUNWRAP_RUBRIC_DISCLAIMER } from "@/lib/types";
import { SunwrapLogo } from "./SunwrapLogo";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-linen)]/90 mt-auto">
      <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-10">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2">
            <SunwrapLogo compact />
            <p className="text-[13px] leading-[1.55] text-[var(--ink-secondary)] max-w-[56ch]">
              Wrap tokenized gold, stocks, and Solana favorites into non-custodial
              cards with transparent safety checks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] font-medium text-[var(--ink-secondary)]">
            <a
              href="https://www.coingecko.com/en/api/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[var(--border-paper)] underline-offset-4 hover:text-[var(--ink-primary)] hover:decoration-[var(--ink-primary)] transition-colors"
            >
              Market &amp; RWA data powered by CoinGecko API
            </a>
            <a
              href="https://www.geckoterminal.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[var(--border-paper)] underline-offset-4 hover:text-[var(--ink-primary)] hover:decoration-[var(--ink-primary)] transition-colors"
            >
              On-chain DEX data provided by GeckoTerminal
            </a>
            <a
              href="https://jup.ag"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[var(--border-paper)] underline-offset-4 hover:text-[var(--ink-primary)] hover:decoration-[var(--ink-primary)] transition-colors"
            >
              Cash-out routing via Jupiter
            </a>
          </div>
        </div>

        <p className="mt-6 pt-5 border-t border-[var(--border-subtle)] text-[12px] leading-[1.55] text-[var(--ink-muted)] max-w-[92ch]">
          {SUNWRAP_RUBRIC_DISCLAIMER}
        </p>
      </div>
    </footer>
  );
}
