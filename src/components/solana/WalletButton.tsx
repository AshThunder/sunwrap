"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  LogOut,
  Wallet,
} from "lucide-react";
import { truncateAddress } from "@/lib/solana-envelope";

export interface WalletButtonProps {
  /** Additional utility classes for positioning or sizing inside headers/cards. */
  className?: string;
  /** Compact spacing variant for narrow mobile viewports. */
  compact?: boolean;
  /** Custom label when disconnected. Defaults to "Connect wallet". */
  connectLabel?: string;
}

const emptySubscribe = () => () => {};
const getClientMounted = () => true;
const getServerMounted = () => false;

/**
 * Sunlit stationery-styled Solana wallet button for Sunwrap.
 * Uses warm cream surfaces, espresso ink borders, and an emerald live-connection dot
 * instead of default dark-purple wallet adapter chrome.
 */
export function WalletButton({
  className = "",
  compact = false,
  connectLabel = "Connect wallet",
}: WalletButtonProps) {
  const { publicKey, wallet, connected, connecting, disconnect } = useWallet();
  const { setVisible } = useWalletModal();

  const mounted = useSyncExternalStore(
    emptySubscribe,
    getClientMounted,
    getServerMounted
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const address = publicKey?.toBase58() ?? null;
  const walletName = wallet?.adapter.name ?? "Solana Wallet";

  const handleOpenModal = useCallback(() => {
    setMenuOpen(false);
    setVisible(true);
  }, [setVisible]);

  const handleCopyAddress = useCallback(async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in non-secure contexts; ignore cleanly.
    }
  }, [address]);

  const handleDisconnect = useCallback(async () => {
    setMenuOpen(false);
    try {
      await disconnect();
    } catch {
      // Ignore disconnect errors cleanly.
    }
  }, [disconnect]);

  const sizeClasses = compact
    ? "h-9 px-3.5 text-xs gap-1.5"
    : "h-10 px-4 text-sm gap-2";

  // SSR & pre-hydration safe placeholder matching disconnected dimensions.
  if (!mounted || !connected || !address) {
    return (
      <button
        type="button"
        onClick={handleOpenModal}
        disabled={mounted && connecting}
        className={`inline-flex items-center justify-center rounded-full border border-[#8E7D67] bg-[#FFFDF9] font-medium text-[#231B15] shadow-[0_1px_2px_rgba(35,27,21,0.06)] transition-colors duration-150 hover:border-[#231B15] hover:bg-[#F2EBD9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8422A]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF6EE] disabled:cursor-wait disabled:opacity-75 cursor-pointer whitespace-nowrap ${sizeClasses} ${className}`}
      >
        {mounted && connecting ? (
          <>
            <Loader2
              className="h-4 w-4 animate-spin text-[#B8422A]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>Connecting...</span>
          </>
        ) : (
          <>
            <Wallet
              className="h-4 w-4 text-[#B8422A]"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{connectLabel}</span>
          </>
        )}
      </button>
    );
  }

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className={`inline-flex items-center justify-center rounded-full border border-[#8E7D67] bg-[#FFFDF9] font-medium text-[#231B15] shadow-[0_1px_2px_rgba(35,27,21,0.06)] transition-colors duration-150 hover:border-[#231B15] hover:bg-[#F2EBD9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B8422A]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF6EE] cursor-pointer whitespace-nowrap ${sizeClasses}`}
      >
        <span
          className="h-2 w-2 shrink-0 rounded-full bg-[#176B4B] ring-2 ring-[#176B4B]/20"
          aria-hidden="true"
        />
        <span className="font-mono text-[13px] tracking-tight tabular-nums">
          {truncateAddress(address, 4)}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#54473D] transition-transform duration-150 ${
            menuOpen ? "rotate-180" : ""
          }`}
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label="Wallet actions"
          className="absolute right-0 z-50 mt-2 w-60 origin-top-right rounded-xl border border-[#DDD3C1] bg-[#FFFDF9] p-1.5 text-[#231B15] shadow-[0_12px_32px_-8px_rgba(35,27,21,0.16)]"
        >
          <div className="border-b border-[#EAE0CE] px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#54473D]">
              <span
                className="h-2 w-2 rounded-full bg-[#176B4B]"
                aria-hidden="true"
              />
              <span className="truncate">{walletName}</span>
            </div>
            <p className="mt-1 font-mono text-xs text-[#231B15] tabular-nums">
              {truncateAddress(address, 6)}
            </p>
          </div>

          <div className="py-1">
            <button
              type="button"
              role="menuitem"
              onClick={handleCopyAddress}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-[#231B15] transition-colors hover:bg-[#F2EBD9] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check
                    className="h-4 w-4 text-[#176B4B]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[#176B4B]">
                    Copied address
                  </span>
                </>
              ) : (
                <>
                  <Copy
                    className="h-4 w-4 text-[#54473D]"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>Copy address</span>
                </>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handleOpenModal}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-[#231B15] transition-colors hover:bg-[#F2EBD9] cursor-pointer"
            >
              <ArrowLeftRight
                className="h-4 w-4 text-[#54473D]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>Switch wallet</span>
            </button>

            <a
              role="menuitem"
              href={`https://solscan.io/account/${address}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMenuOpen(false)}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-[#231B15] transition-colors hover:bg-[#F2EBD9]"
            >
              <ExternalLink
                className="h-4 w-4 text-[#54473D]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>View on Solscan</span>
            </a>
          </div>

          <div className="border-t border-[#EAE0CE] pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={handleDisconnect}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-[#A62632] transition-colors hover:bg-[#FCEFEF] cursor-pointer"
            >
              <LogOut
                className="h-4 w-4 text-[#A62632]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>Disconnect</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default WalletButton;
