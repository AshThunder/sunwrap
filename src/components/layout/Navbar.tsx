"use client";

import Link from "next/link";
import { WalletButton } from "@/components/solana/WalletButton";
import { FIAT_CURRENCIES, type FiatCurrency } from "@/lib/types";
import { useFiatCurrency } from "./FiatCurrencyContext";
import { SunwrapLogo } from "./SunwrapLogo";

interface NavbarProps {
  variant?: "home" | "gift";
}

export function Navbar({ variant = "home" }: NavbarProps) {
  const { currency, setCurrency } = useFiatCurrency();

  return (
    <header
      className={`sticky top-0 z-[45] border-b border-[var(--border-subtle)] bg-[#FAF6EE]/88 backdrop-blur-md ${
        variant === "gift" ? "h-14" : "h-14 sm:h-16"
      }`}
    >
      <div className="max-w-[1240px] h-full mx-auto px-3 sm:px-8 flex items-center justify-between gap-2 sm:gap-3">
        <SunwrapLogo compact={variant === "gift"} />

        <nav
          aria-label="Primary navigation"
          className="flex items-center gap-1.5 sm:gap-4 min-w-0"
        >
          {variant === "home" ? (
            <>
              <a
                href="#preview"
                className="hidden md:inline-flex items-center px-2 py-1.5 text-[13.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                Unwrap Preview
              </a>
              <a
                href="#wrap"
                className="inline-flex items-center px-1.5 sm:px-2 py-1.5 text-[12.5px] sm:text-[13.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
              >
                <span className="sm:hidden">Wrap</span>
                <span className="hidden sm:inline">Wrap a Gift</span>
              </a>
            </>
          ) : (
            <Link
              href="/#wrap"
              className="inline-flex items-center px-1.5 sm:px-2 py-1.5 text-[12.5px] sm:text-[13.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap"
            >
              <span className="sm:hidden">Wrap</span>
              <span className="hidden sm:inline">Wrap your own gift</span>
            </Link>
          )}

          {/* Compact Mobile Fiat Currency Selector (< sm: 3-letter code keeps 390px well under budget) */}
          <label className="inline-flex items-center sm:hidden">
            <span className="sr-only">Display currency</span>
            <select
              aria-label="Select display currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as FiatCurrency)}
              className="h-9 rounded-full border border-[var(--border-paper)] bg-[var(--surface-parchment)] px-2 text-[12px] font-semibold text-[var(--ink-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
            >
              {FIAT_CURRENCIES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.code.toUpperCase()}
                </option>
              ))}
            </select>
          </label>

          {/* Desktop Fiat Currency Selector (sm+: code + symbol) */}
          <label className="hidden sm:inline-flex items-center">
            <span className="sr-only">Display currency</span>
            <select
              aria-label="Select display currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as FiatCurrency)}
              className="h-10 rounded-full border border-[var(--border-paper)] bg-[var(--surface-parchment)] hover:border-[var(--border-input)] px-3 text-[13px] font-semibold text-[var(--ink-primary)] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
            >
              {FIAT_CURRENCIES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.code.toUpperCase()} {item.symbol}
                </option>
              ))}
            </select>
          </label>

          {/* Sunlit Wallet Button */}
          <div className="hidden sm:block shrink-0">
            <WalletButton compact={variant === "gift"} />
          </div>
          <div className="sm:hidden shrink-0">
            <WalletButton
              compact
              connectLabel="Wallet"
              className="!px-2.5 !text-[12px]"
            />
          </div>
        </nav>
      </div>
    </header>
  );
}
