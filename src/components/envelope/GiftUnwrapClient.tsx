"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileText,
  Gift,
  RefreshCw,
  Sparkles,
  Wallet,
} from "lucide-react";
import { GiftEnvelope } from "@/components/envelope/GiftEnvelope";
import { EvidenceReceiptDrawer } from "@/components/evidence/EvidenceReceiptDrawer";
import { useFiatCurrency } from "@/components/layout/FiatCurrencyContext";
import { SOL_MINT, USDC_MINT } from "@/lib/curated-gifts";
import {
  cleanCopy,
  computeTokenAmountFromUsd,
  convertFiatToUsd,
  convertUsdToFiat,
  formatFiat,
  formatTokenAmount,
} from "@/lib/format";
import {
  isValidSolanaAddress,
  parseEnvelopeFromUrl,
  truncateAddress,
  type ParsedEnvelopeResult,
} from "@/lib/solana-envelope";
import {
  buildClaimEnvelopeTransaction,
  buildJupiterCashoutSwap,
  executeJupiterUltraOrder,
  getSolanaConnection,
  submitSignedClaimTransaction,
  toRawTokenAmount,
  uint8ArrayToBase64,
} from "@/lib/solana-tx";
import type {
  FiatCurrency,
  JupiterQuoteSummary,
  TokenEvaluationResponse,
} from "@/lib/types";

interface EnvelopeBalanceResponse {
  pubkey: string;
  mint: string;
  solBalance: number;
  solLamports: string;
  tokenBalance: number;
  rawTokenBalance: string;
  decimals: number;
  tokenProgram: "native" | "spl-token" | "token-2022" | "unknown";
  isFunded: boolean;
  isClaimed: boolean;
  rpcStatus: "ok" | "rate-limited" | "unavailable";
  checkedAt: string;
  error?: string;
}

interface GiftUnwrapClientProps {
  initialSearchParams: Record<string, string>;
}

export function GiftUnwrapClient({
  initialSearchParams,
}: GiftUnwrapClientProps) {
  const { currency, setCurrency, rates } = useFiatCurrency();
  const { publicKey, connected, signTransaction, sendTransaction } = useWallet();
  const { setVisible: setWalletModalVisible } = useWalletModal();

  // Client-only hash parsing so `#claim=<secret>` is never lost on SSR
  const [urlHash, setUrlHash] = useState<string>("");
  const [hashReady, setHashReady] = useState<boolean>(false);

  useEffect(() => {
    const readHash = () => {
      setUrlHash(window.location.hash || "");
      setHashReady(true);
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);

  const parsed: ParsedEnvelopeResult = useMemo(
    () => parseEnvelopeFromUrl(initialSearchParams, urlHash),
    [initialSearchParams, urlHash]
  );

  const envelope = parsed.data;

  // Prefer sender's URL fiat currency initially; recipient can switch freely on card or navbar
  const [cardCurrencyOverride, setCardCurrencyOverride] =
    useState<FiatCurrency | null>(
      initialSearchParams.fiat ? envelope.fiatCurrency : null
    );
  const displayCurrency: FiatCurrency = cardCurrencyOverride ?? currency;

  const handleCurrencyChange = useCallback(
    (next: FiatCurrency) => {
      setCardCurrencyOverride(next);
      setCurrency(next);
    },
    [setCurrency]
  );

  const [evaluation, setEvaluation] = useState<TokenEvaluationResponse | null>(
    null
  );
  const [evalLoading, setEvalLoading] = useState<boolean>(true);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [evalRetryCount, setEvalRetryCount] = useState<number>(0);

  const [balance, setBalance] = useState<EnvelopeBalanceResponse | null>(null);
  const [balanceLoading, setBalanceLoading] = useState<boolean>(false);
  const [balanceRetryCount, setBalanceRetryCount] = useState<number>(0);

  const [receiptOpen, setReceiptOpen] = useState<boolean>(false);

  // Claim & Cash-out execution state
  const [manualAddressOpen, setManualAddressOpen] = useState<boolean>(false);
  const [manualAddress, setManualAddress] = useState<string>("");
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [claimTxSig, setClaimTxSig] = useState<string | null>(null);
  const [claimedToAddress, setClaimedToAddress] = useState<string | null>(null);
  const [swapTxSig, setSwapTxSig] = useState<string | null>(null);
  const [liveTestQuote, setLiveTestQuote] =
    useState<JupiterQuoteSummary | null>(null);
  const [testQuoteLoading, setTestQuoteLoading] = useState<boolean>(false);

  const initialUsdAmount = useMemo(() => {
    const usd = convertFiatToUsd(
      envelope.fiatAmount,
      envelope.fiatCurrency,
      rates
    );
    return Math.max(1, Math.round(usd * 100) / 100);
  }, [envelope.fiatAmount, envelope.fiatCurrency, rates]);

  // Load live CoinGecko + Jupiter evaluation
  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams({
      mint: envelope.mint,
      amountUsd: String(initialUsdAmount),
    });

    fetch(`/api/cg/evaluate?${qs.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Evaluation returned ${res.status}`);
        return (await res.json()) as TokenEvaluationResponse;
      })
      .then((data) => {
        setEvaluation(data);
        setEvalError(null);
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name === "AbortError") return;
        setEvalError(
          err instanceof Error
            ? err.message
            : "Live market data is taking a moment to refresh."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setEvalLoading(false);
        }
      });

    return () => controller.abort();
  }, [envelope.mint, evalRetryCount, initialUsdAmount]);

  const triggerReloadEvaluation = useCallback(() => {
    setEvalLoading(true);
    setEvalError(null);
    setEvalRetryCount((c) => c + 1);
  }, []);

  // Load live on-chain envelope balance whenever envelopePubkey is present
  useEffect(() => {
    if (!hashReady || !parsed.envelopePubkey) return;
    const controller = new AbortController();
    const qs = new URLSearchParams({
      pubkey: parsed.envelopePubkey,
      mint: envelope.mint,
    });
    if (envelope.txSignature) {
      qs.set("tx", envelope.txSignature);
    }

    fetch(`/api/solana/envelope-balance?${qs.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as EnvelopeBalanceResponse;
      })
      .then((data) => {
        if (data) setBalance(data);
      })
      .catch(() => {
        // RPC error handled gracefully via balance state
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setBalanceLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    balanceRetryCount,
    envelope.mint,
    envelope.txSignature,
    hashReady,
    parsed.envelopePubkey,
  ]);

  const triggerReloadBalance = useCallback(() => {
    setBalanceLoading(true);
    setBalanceRetryCount((c) => c + 1);
  }, []);

  // Live on-chain override token quantity if funded
  const overrideTokenAmount =
    balance?.isFunded && balance.tokenBalance > 0
      ? balance.tokenBalance
      : null;

  const effectiveUsdValue = useMemo(() => {
    if (
      overrideTokenAmount !== null &&
      evaluation?.asset?.priceUsd &&
      evaluation.asset.priceUsd > 0
    ) {
      return overrideTokenAmount * evaluation.asset.priceUsd;
    }
    return initialUsdAmount;
  }, [evaluation?.asset?.priceUsd, initialUsdAmount, overrideTokenAmount]);

  const cashoutOutputMint =
    envelope.mint === USDC_MINT ? SOL_MINT : USDC_MINT;
  const cashoutOutputSymbol = envelope.mint === USDC_MINT ? "SOL" : "USDC";

  const isMagicClaim = envelope.mode === "magic-claim";
  const isAlreadyClaimed = Boolean(claimTxSig) || Boolean(balance?.isClaimed);
  const canClaimNow =
    isMagicClaim &&
    parsed.hasValidSecret &&
    !isAlreadyClaimed &&
    (balance?.isFunded || balance?.rpcStatus !== "ok" || !balance);

  const handleClaimToAddress = async (destination: string) => {
    setActionError(null);
    if (!parsed.claimSecretBase58) {
      setActionError(
        "This link is missing its private #claim fragment. Ask the sender to re-share the full link."
      );
      return;
    }
    if (!isValidSolanaAddress(destination)) {
      setActionError("Please enter a valid Solana wallet address.");
      return;
    }

    setActionBusy("Claiming gift to wallet (zero gas needed)...");
    try {
      const connection = getSolanaConnection("confirmed");
      const built = await buildClaimEnvelopeTransaction({
        connection,
        claimSecretBase58: parsed.claimSecretBase58,
        recipientPubkey: destination,
        mint: envelope.mint,
        decimals: evaluation?.asset?.decimals ?? envelope.decimals,
      });

      const sig = await submitSignedClaimTransaction(
        connection,
        built.transaction,
        built.blockhash,
        built.lastValidBlockHeight
      );

      setClaimTxSig(sig);
      setClaimedToAddress(destination);
      triggerReloadBalance();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? cleanCopy(err.message)
          : "Could not complete the claim transaction. Please try again."
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleUnwrapAndCashout = async () => {
    setActionError(null);
    if (!connected || !publicKey) {
      setWalletModalVisible(true);
      return;
    }

    const connection = getSolanaConnection("confirmed");
    const decimals = evaluation?.asset?.decimals ?? envelope.decimals;
    let rawAmountToSwap: bigint = BigInt(0);

    try {
      // First: Claim from ephemeral envelope to connected wallet if still funded
      if (canClaimNow && parsed.claimSecretBase58) {
        setActionBusy("1 of 2: Claiming tokens from envelope...");
        const builtClaim = await buildClaimEnvelopeTransaction({
          connection,
          claimSecretBase58: parsed.claimSecretBase58,
          recipientPubkey: publicKey,
          mint: envelope.mint,
          decimals,
        });
        const claimSig = await submitSignedClaimTransaction(
          connection,
          builtClaim.transaction,
          builtClaim.blockhash,
          builtClaim.lastValidBlockHeight
        );
        setClaimTxSig(claimSig);
        setClaimedToAddress(publicKey.toBase58());
        rawAmountToSwap = builtClaim.claimedRawTokenAmount;
      } else if (
        balance?.rawTokenBalance &&
        BigInt(balance.rawTokenBalance) > BigInt(0)
      ) {
        rawAmountToSwap = BigInt(balance.rawTokenBalance);
      } else {
        const estimatedQty = computeTokenAmountFromUsd(
          effectiveUsdValue,
          evaluation?.asset?.priceUsd
        );
        if (estimatedQty && estimatedQty > 0) {
          rawAmountToSwap = toRawTokenAmount(estimatedQty, decimals);
        }
      }

      if (rawAmountToSwap <= BigInt(0)) {
        throw new Error("Could not determine token amount to cash out.");
      }

      // Next: Prepare & execute live Jupiter swap to USDC (or SOL)
      setActionBusy(`2 of 2: Preparing Jupiter cash-out to ${cashoutOutputSymbol}...`);
      const swapOrder = await buildJupiterCashoutSwap({
        inputMint: envelope.mint,
        outputMint: cashoutOutputMint,
        rawAmount: rawAmountToSwap,
        takerPubkey: publicKey.toBase58(),
      });

      if (
        swapOrder.provider === "jupiter-ultra" &&
        swapOrder.requestId &&
        signTransaction
      ) {
        setActionBusy(`Please approve Jupiter cash-out in your wallet...`);
        const signedTx = await signTransaction(swapOrder.transaction);
        const signedBase64 = uint8ArrayToBase64(signedTx.serialize());
        const execResult = await executeJupiterUltraOrder({
          signedTransactionBase64: signedBase64,
          requestId: swapOrder.requestId,
        });
        if (!execResult.signature) {
          throw new Error(
            execResult.error || "Jupiter Ultra swap did not return a signature."
          );
        }
        setSwapTxSig(execResult.signature);
      } else {
        setActionBusy(`Please approve Jupiter swap in your wallet...`);
        const sig = await sendTransaction(swapOrder.transaction, connection);
        await connection.confirmTransaction(sig, "confirmed");
        setSwapTxSig(sig);
      }

      triggerReloadBalance();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? cleanCopy(err.message)
          : "Cash-out swap did not complete. Your claimed tokens remain safely in your wallet."
      );
    } finally {
      setActionBusy(null);
    }
  };

  const handleTestPreviewCashoutQuote = async () => {
    setTestQuoteLoading(true);
    setActionError(null);
    try {
      const decimals = evaluation?.asset?.decimals ?? envelope.decimals;
      const qty = computeTokenAmountFromUsd(
        effectiveUsdValue,
        evaluation?.asset?.priceUsd
      );
      if (!qty || qty <= 0) {
        throw new Error("Wait for live token price before testing a quote.");
      }
      const rawAmt = toRawTokenAmount(qty, decimals).toString();
      const qs = new URLSearchParams({
        inputMint: envelope.mint,
        outputMint: cashoutOutputMint,
        amount: rawAmt,
      });
      const res = await fetch(`/api/jupiter/quote?${qs.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error("No live Jupiter cash-out route found right now.");
      }
      const quote = (await res.json()) as JupiterQuoteSummary;
      setLiveTestQuote(quote);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? cleanCopy(err.message)
          : "Could not refresh live Jupiter quote right now."
      );
    } finally {
      setTestQuoteLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
      <div className="w-full max-w-[560px] space-y-5">
        {/* Status Pill Above Envelope */}
        <div className="flex justify-center">
          {isMagicClaim ? (
            isAlreadyClaimed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seal-emerald-bg)] border border-[var(--seal-emerald)]/35 px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--seal-emerald)]">
                <CheckCircle2 size={14} strokeWidth={1.6} />
                <span>Claimed on Solana</span>
              </span>
            ) : balanceLoading ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-linen-tray)] border border-[var(--border-subtle)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ink-muted)] animate-pulse">
                Checking onchain Solana envelope...
              </span>
            ) : balance?.isFunded ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seal-emerald-bg)] border border-[var(--seal-emerald)]/35 px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--seal-emerald)]">
                <Gift size={14} strokeWidth={1.6} />
                <span>
                  Funded Solana gift ready to claim (
                  {formatTokenAmount(balance.tokenBalance, envelope.symbol)})
                </span>
              </span>
            ) : balance?.rpcStatus && balance.rpcStatus !== "ok" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seal-amber-bg)] border border-[var(--seal-amber-wax)]/50 px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--seal-amber-ink)]">
                <AlertTriangle size={14} strokeWidth={1.6} />
                <span>Solana RPC busy, envelope ready to inspect</span>
              </span>
            ) : !parsed.hasValidSecret ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seal-amber-bg)] border border-[var(--seal-amber-wax)]/50 px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--seal-amber-ink)]">
                <AlertTriangle size={14} strokeWidth={1.6} />
                <span>View-only link (claim key missing from URL fragment)</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-linen-tray)] border border-[var(--border-subtle)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ink-secondary)]">
                <Gift size={14} strokeWidth={1.6} />
                <span>Awaiting onchain funding</span>
              </span>
            )
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-linen-tray)] border border-[var(--border-subtle)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ink-secondary)]">
              <Sparkles size={14} strokeWidth={1.5} />
              <span>
                Interactive Live Preview (Real CoinGecko &amp; Jupiter Prices)
              </span>
            </span>
          )}
        </div>

        {/* Centerpiece Interactive Sealed Envelope */}
        <GiftEnvelope
          occasion={envelope.occasion}
          toName={envelope.toName}
          fromName={envelope.fromName}
          message={envelope.message}
          amountUsd={effectiveUsdValue}
          overrideTokenAmount={overrideTokenAmount}
          fiatCurrency={displayCurrency}
          fiatRates={rates}
          onFiatCurrencyChange={handleCurrencyChange}
          evaluation={evaluation}
          loading={evalLoading}
          error={evalError}
          onRetry={triggerReloadEvaluation}
          onInspectReceipt={
            evaluation ? () => setReceiptOpen(true) : undefined
          }
          sealedHint="Tap the wax seal to open your gift."
          cardActions={
            <div className="space-y-3.5">
              {/* Inline action errors */}
              {actionError && (
                <div className="rounded-[8px] border border-[var(--seal-crimson-wax)] bg-[var(--seal-crimson-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--seal-crimson-ink)] flex items-start gap-2">
                  <AlertTriangle
                    size={15}
                    strokeWidth={1.6}
                    className="shrink-0 mt-0.5"
                  />
                  <span>{actionError}</span>
                </div>
              )}

              {/* Success Confirmation States */}
              {(claimTxSig || swapTxSig) && (
                <div className="rounded-[10px] border border-[var(--seal-emerald)]/40 bg-[var(--seal-emerald-bg)] p-3.5 space-y-2">
                  <p className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[var(--seal-emerald)]">
                    <CheckCircle2 size={16} strokeWidth={1.7} />
                    <span>
                      {swapTxSig
                        ? `Unwrapped and cashed out to ${cashoutOutputSymbol}!`
                        : `Gift claimed to ${truncateAddress(
                            claimedToAddress || "",
                            5
                          )}`}
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-[12.5px] font-semibold">
                    {claimTxSig && (
                      <a
                        href={`https://solscan.io/tx/${claimTxSig}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--seal-emerald)] underline underline-offset-2"
                      >
                        <span>Claim tx on Solscan</span>
                        <ExternalLink size={12} strokeWidth={1.5} />
                      </a>
                    )}
                    {swapTxSig && (
                      <a
                        href={`https://solscan.io/tx/${swapTxSig}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--seal-emerald)] underline underline-offset-2"
                      >
                        <span>Cash-out tx on Solscan</span>
                        <ExternalLink size={12} strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {/* MAGIC CLAIM RECIPIENT ACTIONS */}
              {isMagicClaim && !isAlreadyClaimed && parsed.hasValidSecret ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <button
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() => {
                        if (connected && publicKey) {
                          void handleClaimToAddress(publicKey.toBase58());
                        } else {
                          setWalletModalVisible(true);
                        }
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[var(--wax-terracotta)] hover:bg-[var(--wax-terracotta-hover)] disabled:opacity-55 text-[var(--ink-on-accent)] px-5 py-3 min-h-[48px] text-[14px] font-semibold whitespace-nowrap transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <Wallet size={16} strokeWidth={1.6} />
                      <span>
                        {actionBusy
                          ? actionBusy
                          : connected
                            ? "Claim to My Wallet"
                            : "Connect & Claim to Wallet"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(actionBusy)}
                      onClick={() => void handleUnwrapAndCashout()}
                      className="flex-1 inline-flex items-center justify-center gap-2 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] disabled:opacity-55 text-[var(--ink-primary)] px-5 py-3 min-h-[48px] text-[13.5px] font-semibold whitespace-nowrap transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <ArrowRightLeft size={15} strokeWidth={1.6} />
                      <span>Cash Out to {cashoutOutputSymbol}</span>
                    </button>
                  </div>

                  {/* Gasless Paste-Any-Address Option */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setManualAddressOpen((v) => !v)}
                      className="text-[12.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline decoration-[var(--border-paper)] underline-offset-4 cursor-pointer"
                    >
                      {manualAddressOpen
                        ? "Hide address input"
                        : "Or paste any Solana address (0 SOL needed for gas)"}
                    </button>

                    {manualAddressOpen && (
                      <div className="mt-2.5 flex flex-col sm:flex-row gap-2">
                        <label htmlFor="claim-manual-address" className="sr-only">
                          Destination Solana address
                        </label>
                        <input
                          id="claim-manual-address"
                          type="text"
                          value={manualAddress}
                          onChange={(e) => setManualAddress(e.target.value)}
                          placeholder="Paste any Solana wallet address..."
                          className="flex-1 rounded-[8px] border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3 py-2.5 font-mono text-[12.5px] text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)]"
                        />
                        <button
                          type="button"
                          disabled={Boolean(actionBusy)}
                          onClick={() =>
                            void handleClaimToAddress(manualAddress.trim())
                          }
                          className="rounded-full bg-[var(--ink-primary)] text-[var(--ink-on-accent)] px-4 py-2.5 min-h-[44px] text-[13px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-55"
                        >
                          Claim gaslessly
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : isAlreadyClaimed ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href="/#wrap"
                    className="inline-flex items-center justify-center rounded-full bg-[var(--wax-terracotta)] hover:bg-[var(--wax-terracotta-hover)] text-[var(--ink-on-accent)] px-5 py-2.5 min-h-[44px] text-[13.5px] font-semibold whitespace-nowrap"
                  >
                    Wrap a gift for someone else
                  </Link>
                  {evaluation && (
                    <button
                      type="button"
                      onClick={() => setReceiptOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] px-4 py-2.5 min-h-[44px] text-[13px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-linen-tray)] cursor-pointer whitespace-nowrap"
                    >
                      <FileText size={14} strokeWidth={1.5} />
                      <span>Inspect receipt</span>
                    </button>
                  )}
                </div>
              ) : (
                /* PREVIEW / SOLANA PAY MODE ACTIONS */
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <Link
                      href="/#wrap"
                      className="flex-1 inline-flex items-center justify-center rounded-full bg-[var(--wax-terracotta)] hover:bg-[var(--wax-terracotta-hover)] text-[var(--ink-on-accent)] px-5 py-3 min-h-[46px] text-[14px] font-semibold whitespace-nowrap transition-all active:scale-[0.98]"
                    >
                      Wrap a real gift like this
                    </Link>

                    <button
                      type="button"
                      disabled={testQuoteLoading}
                      onClick={() => void handleTestPreviewCashoutQuote()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] text-[var(--ink-primary)] px-4 py-3 min-h-[46px] text-[13.5px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-55"
                    >
                      <RefreshCw
                        size={14}
                        strokeWidth={1.5}
                        className={testQuoteLoading ? "animate-spin" : ""}
                      />
                      <span>
                        {testQuoteLoading
                          ? "Checking Jupiter..."
                          : "Test Cash-Out Quote"}
                      </span>
                    </button>
                  </div>

                  {liveTestQuote && (
                    <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-linen)] px-3.5 py-2.5 text-[12.5px] text-[var(--ink-secondary)] space-y-1">
                      <p className="font-semibold text-[var(--ink-primary)] tabular-nums">
                        Live Jupiter quote:{" "}
                        {liveTestQuote.outUsdValue !== null
                          ? formatFiat(
                              convertUsdToFiat(
                                liveTestQuote.outUsdValue,
                                displayCurrency,
                                rates
                              ),
                              displayCurrency,
                              { includeCode: true }
                            )
                          : `${liveTestQuote.outAmount} base units`}{" "}
                        in {cashoutOutputSymbol}
                      </p>
                      <p className="text-[12px] text-[var(--ink-muted)]">
                        Route: {cleanCopy(liveTestQuote.routeLabel)}
                        {liveTestQuote.priceImpactPct !== null
                          ? ` · Price impact: ${liveTestQuote.priceImpactPct.toFixed(2)}%`
                          : ""}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          }
        />

        {/* Gentle New-to-Crypto Helper */}
        <details className="group rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)]/90 shadow-[var(--shadow-paper-sm)]">
          <summary className="flex items-center justify-between gap-3 px-4 py-3.5 text-[13.5px] font-semibold text-[var(--ink-primary)] cursor-pointer list-none select-none">
            <span>New to Solana? Here is how to claim in 60 seconds.</span>
            <ChevronDown
              size={16}
              strokeWidth={1.5}
              className="text-[var(--ink-muted)] transition-transform group-open:rotate-180 shrink-0"
            />
          </summary>
          <ol className="px-4 pb-4 pt-1 space-y-2 text-[13px] leading-[1.55] text-[var(--ink-secondary)] list-decimal list-inside border-t border-[var(--border-subtle)]">
            <li>
              Install a free Solana wallet app like Phantom or Solflare on your
              phone or browser.
            </li>
            <li>
              Tap the wax seal above, then connect your wallet or paste your
              public address. You do not need any SOL for gas fees because your
              sender tucked a tiny fee stipend inside the envelope.
            </li>
            <li>
              Keep your gift right in your wallet, or tap Cash Out to convert it
              into digital dollars (USDC) at live Jupiter market prices.
            </li>
          </ol>
        </details>
      </div>

      {/* Slide-Over Archival CoinGecko Evidence Receipt Drawer */}
      <EvidenceReceiptDrawer
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        evaluation={evaluation}
        amountUsd={effectiveUsdValue}
        fiatCurrency={displayCurrency}
        fiatRates={rates}
      />
    </div>
  );
}
