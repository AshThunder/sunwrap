"use client";

import "@solana/wallet-adapter-react-ui/styles.css";

import { useCallback, useMemo, type ReactNode } from "react";
import type { Adapter, WalletError } from "@solana/wallet-adapter-base";
import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PUBLIC_SOLANA_WS_URL, getSolanaRpcEndpoint } from "@/lib/solana-tx";

export interface SolanaProviderProps {
  children: ReactNode;
  /** Optional custom Solana RPC endpoint override. Defaults to the same-origin `/api/solana/rpc` proxy (server-side Helius/public failover). */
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

  // The HTTP proxy has no WebSocket; point optional subscriptions at a public WS
  // (confirmations use HTTP polling, so a WS hiccup never blocks a gift).
  const connectionConfig = useMemo(
    () => ({
      commitment: "confirmed" as const,
      disableRetryOnRateLimit: false,
      wsEndpoint: PUBLIC_SOLANA_WS_URL,
    }),
    []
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
      config={connectionConfig}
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
