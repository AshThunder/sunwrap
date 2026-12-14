"use client";

import "@solana/wallet-adapter-react-ui/styles.css";

import { useCallback, useMemo, type ReactNode } from "react";
import type { Adapter, WalletError } from "@solana/wallet-adapter-base";
import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { getSolanaRpcEndpoint } from "@/lib/solana-tx";

export interface SolanaProviderProps {
  children: ReactNode;
  /** Optional custom Solana RPC endpoint override. Defaults to NEXT_PUBLIC_SOLANA_RPC_URL or Mainnet Beta. */
  endpoint?: string;
  /** Automatically reconnect a previously approved wallet on page load. Defaults to true. */
  autoConnect?: boolean;
}

/**
 * Client-side Solana connection and Wallet Standard provider for Sunwrap.
 *
 * Uses an empty legacy `wallets` array so Wallet Standard automatically discovers
 * Phantom, Solflare, Backpack, and Solana Seeker Mobile Wallet Adapter with zero SSR mismatch.
 */
export function SolanaProvider({
  children,
  endpoint,
  autoConnect = true,
}: SolanaProviderProps) {
  const rpcEndpoint = useMemo(
    () => endpoint?.trim() || getSolanaRpcEndpoint(),
    [endpoint]
  );

  // Wallet Standard auto-discovers modern desktop & Solana Mobile wallets cleanly.
  const wallets = useMemo<Adapter[]>(() => [], []);

  const handleError = useCallback((error: WalletError) => {
    // Ignore user-cancelled connection prompts silently; surface unexpected errors in dev only.
    if (
      error.name === "WalletWindowClosedError" ||
      error.name === "WalletNotReadyError" ||
      error.name === "WalletDisconnectedError"
    ) {
      return;
    }
    if (process.env.NODE_ENV === "development") {
      console.warn("[Sunwrap Wallet]", error.name, error.message);
    }
  }, []);

  return (
    <ConnectionProvider
      endpoint={rpcEndpoint}
      config={{ commitment: "confirmed" }}
    >
      <WalletProvider
        wallets={wallets}
        autoConnect={autoConnect}
        onError={handleError}
      >
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export default SolanaProvider;
