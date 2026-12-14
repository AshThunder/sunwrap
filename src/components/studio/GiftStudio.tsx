"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Gift,
  Link2,
  QrCode,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  Wallet,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { GiftEnvelope } from "@/components/envelope/GiftEnvelope";
import { PostageStamp } from "@/components/envelope/PostageStamp";
import { TokenAvatar } from "@/components/envelope/TokenAvatar";
import { GiftSafeSealPill } from "@/components/envelope/WaxSealBadge";
import { useFiatCurrency } from "@/components/layout/FiatCurrencyContext";
import { CURATED_GIFTS, SOL_MINT } from "@/lib/curated-gifts";
import {
  cleanCopy,
  computeTokenAmountFromUsd,
  convertFiatToUsd,
  convertUsdToFiat,
  formatCompactUsd,
  formatFiat,
  formatSignedPercent,
  formatTokenAmount,
  formatUsdPrice,
  getAssetCategoryLabel,
  getCurrencyMeta,
  getOccasionMeta,
  getPresetFiatAmounts,
  OCCASION_LIST,
} from "@/lib/format";
import {
  buildActionApiUrl,
  buildDialectBlinkUrl,
  buildEnvelopeUrl,
  buildSolanaActionUri,
  buildSolanaPayUri,
  createEphemeralEnvelope,
  isValidSolanaAddress,
  truncateAddress,
} from "@/lib/solana-envelope";
import {
  buildFundEnvelopeTransaction,
  DEFAULT_GAS_STIPEND_LAMPORTS,
  getSolanaConnection,
  confirmSignatureByPolling,
  formatFriendlySolanaError,
  toRawTokenAmount,
} from "@/lib/solana-tx";
import {
  FIAT_CURRENCIES,
  type ApiResponseMeta,
  type DiscoveryAssetsResponse,
  type EnvelopeOccasion,
  type FiatCurrency,
  type GiftAsset,
  type TokenEvaluationResponse,
} from "@/lib/types";

type ShelfTab =
  | "rwa"
  | "favorites"
  | "trending"
  | "new-pools"
  | "megafilter"
  | "search";

type DeliveryOption = "magic-claim" | "preview" | "solana-pay" | "blink";

export interface GiftStudioHandle {
  selectFromHero: (preset: {
    mint: string;
    occasion: EnvelopeOccasion;
    amountUsd: number;
    evaluation?: TokenEvaluationResponse | null;
  }) => void;
}

interface GiftStudioProps {
  ref?: Ref<GiftStudioHandle>;
  onOpenReceipt: (
    evaluation: TokenEvaluationResponse,
    amountUsd: number
  ) => void;
}

function makeEnvelopeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}`;
}

interface SealedResult {
  delivery: DeliveryOption;
  giftUrl?: string;
  solanaPayUri?: string;
  blinkUrl?: string;
  solanaActionUri?: string;
  actionApiUrl?: string;
  envelopePubkey?: string;
  txSignature?: string;
  createdAt: string;
}

const DEFAULT_SAFE_GOLD_MINT = CURATED_GIFTS[0].mint;

export function GiftStudio({ ref, onOpenReceipt }: GiftStudioProps) {
  const { currency, setCurrency, rates } = useFiatCurrency();
  const { publicKey, connected, sendTransaction } = useWallet();
  const { setVisible: setWalletModalVisible } = useWalletModal();

  // Asset discovery state
  const [activeTab, setActiveTab] = useState<ShelfTab>("rwa");
  const [curatedAssets, setCuratedAssets] = useState<GiftAsset[]>([]);
  const [curatedMeta, setCuratedMeta] = useState<ApiResponseMeta | null>(null);
  const [curatedLoading, setCuratedLoading] = useState<boolean>(true);
  const [curatedError, setCuratedError] = useState<string | null>(null);

  const [discoverCache, setDiscoverCache] = useState<
    Partial<Record<"trending" | "new-pools" | "megafilter", GiftAsset[]>>
  >({});
  const [discoverLoading, setDiscoverLoading] = useState<boolean>(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<GiftAsset[]>([]);
  const [searchLoading, setSearchLoading] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Selected gift & live evaluation
  const [selectedMint, setSelectedMint] = useState<string>(DEFAULT_SAFE_GOLD_MINT);
  const [evaluation, setEvaluation] = useState<TokenEvaluationResponse | null>(
    null
  );
  const [evalLoading, setEvalLoading] = useState<boolean>(true);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [riskAcknowledged, setRiskAcknowledged] = useState<boolean>(false);

  // Personalization state
  const [fiatAmountInput, setFiatAmountInput] = useState<string>("25");
  const [occasion, setOccasion] = useState<EnvelopeOccasion>("holiday");
  const [toName, setToName] = useState<string>("Maya");
  const [fromName, setFromName] = useState<string>("Alex");
  const [message, setMessage] = useState<string>(
    OCCASION_LIST[0].starterNotes[0].text
  );

  // Delivery & Preview state
  const [delivery, setDelivery] = useState<DeliveryOption>("magic-claim");
  const [solanaPayRecipient, setSolanaPayRecipient] = useState<string>("");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [mobilePreviewVisible, setMobilePreviewVisible] =
    useState<boolean>(false);

  // Sealing / Funding execution state
  const [sealing, setSealing] = useState<boolean>(false);
  const [sealActionError, setSealActionError] = useState<string | null>(null);
  const [sealedResult, setSealedResult] = useState<SealedResult | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const evalReqIdRef = useRef<number>(0);

  // Derived fiat/USD amounts
  const parsedFiatAmount = useMemo(() => {
    const num = Number(fiatAmountInput);
    if (!Number.isFinite(num) || num <= 0) return 25;
    return Math.min(1_000_000, num);
  }, [fiatAmountInput]);

  const amountUsd = useMemo(() => {
    const usd = convertFiatToUsd(parsedFiatAmount, currency, rates);
    return Math.max(1, Math.round(usd * 100) / 100);
  }, [currency, parsedFiatAmount, rates]);

  // Adjust preset input sensibly when switching to high-denomination currencies (JPY / NGN)
  const prevCurrencyRef = useRef<FiatCurrency>(currency);
  useEffect(() => {
    if (prevCurrencyRef.current !== currency) {
      const prevUsd = convertFiatToUsd(
        Number(fiatAmountInput) || 25,
        prevCurrencyRef.current,
        rates
      );
      const converted = convertUsdToFiat(prevUsd, currency, rates);
      const meta = getCurrencyMeta(currency);
      const rounded =
        meta.decimals === 0
          ? String(Math.max(1, Math.round(converted)))
          : String(Math.max(1, Math.round(converted * 100) / 100));
      setFiatAmountInput(rounded);
      prevCurrencyRef.current = currency;
    }
  }, [currency, fiatAmountInput, rates]);

  // Fetch curated shelf on mount
  const fetchCurated = useCallback(async () => {
    setCuratedLoading(true);
    setCuratedError(null);
    try {
      const res = await fetch("/api/cg/curated");
      if (!res.ok) throw new Error(`Curated shelf returned ${res.status}`);
      const data = (await res.json()) as DiscoveryAssetsResponse;
      setCuratedAssets(data.assets ?? []);
      setCuratedMeta(data.meta ?? null);
    } catch (err) {
      setCuratedError(
        err instanceof Error
          ? err.message
          : "Live curated shelf is refreshing."
      );
    } finally {
      setCuratedLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/cg/curated", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Curated shelf returned ${res.status}`);
        return (await res.json()) as DiscoveryAssetsResponse;
      })
      .then((data) => {
        setCuratedAssets(data.assets ?? []);
        setCuratedMeta(data.meta ?? null);
        setCuratedError(null);
      })
      .catch((err: unknown) => {
        if ((err as Error)?.name === "AbortError") return;
        setCuratedError(
          err instanceof Error
            ? err.message
            : "Live curated shelf is refreshing."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCuratedLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  // Fetch discovery lists when user switches to a discovery tab
  const fetchDiscovery = useCallback(
    async (mode: "trending" | "new-pools" | "megafilter", force = false) => {
      if (!force && discoverCache[mode]?.length) return;
      setDiscoverLoading(true);
      setDiscoverError(null);
      try {
        const res = await fetch(`/api/cg/discover?mode=${mode}`);
        if (!res.ok) throw new Error(`Discovery returned ${res.status}`);
        const data = (await res.json()) as DiscoveryAssetsResponse;
        setDiscoverCache((prev) => ({ ...prev, [mode]: data.assets ?? [] }));
      } catch (err) {
        setDiscoverError(
          err instanceof Error
            ? err.message
            : "Live Solana pool discovery is taking a moment."
        );
      } finally {
        setDiscoverLoading(false);
      }
    },
    [discoverCache]
  );

  // Debounced live search across 51M+ Solana tokens
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      setSearchError(null);
      try {
        const res = await fetch(
          `/api/cg/search?q=${encodeURIComponent(q)}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`Search returned ${res.status}`);
        const data = (await res.json()) as DiscoveryAssetsResponse;
        setSearchResults(data.assets ?? []);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setSearchError(
          err instanceof Error
            ? err.message
            : "Live token search is taking a moment to respond."
        );
      } finally {
        setSearchLoading(false);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // Live CoinGecko + Jupiter evaluation for selected token & amount
  const evaluateSelectedToken = useCallback(
    async (mint: string, usd: number) => {
      const reqId = ++evalReqIdRef.current;
      setEvalLoading(true);
      setEvalError(null);
      try {
        const params = new URLSearchParams({
          mint,
          amountUsd: String(usd),
        });
        const res = await fetch(`/api/cg/evaluate?${params.toString()}`);
        if (!res.ok) throw new Error(`Safety check returned ${res.status}`);
        const data = (await res.json()) as TokenEvaluationResponse;
        if (reqId === evalReqIdRef.current) {
          setEvaluation(data);
        }
      } catch (err) {
        if (reqId === evalReqIdRef.current) {
          setEvalError(
            err instanceof Error
              ? err.message
              : "Live market data is taking a moment to refresh."
          );
        }
      } finally {
        if (reqId === evalReqIdRef.current) {
          setEvalLoading(false);
        }
      }
    },
    []
  );

  // Debounce evaluation slightly when typing custom amount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void evaluateSelectedToken(selectedMint, amountUsd);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [amountUsd, evaluateSelectedToken, selectedMint]);

  // Expose clean imperative handle so Hero "Wrap Your Own Gift" updates Studio without effects
  useImperativeHandle(
    ref,
    () => ({
      selectFromHero: (preset) => {
        setSelectedMint(preset.mint);
        setOccasion(preset.occasion);
        const localAmt = convertUsdToFiat(preset.amountUsd, currency, rates);
        const meta = getCurrencyMeta(currency);
        setFiatAmountInput(
          meta.decimals === 0
            ? String(Math.round(localAmt))
            : String(Math.round(localAmt * 100) / 100)
        );
        if (preset.evaluation) {
          setEvaluation(preset.evaluation);
          setEvalLoading(false);
        }
        setRiskAcknowledged(false);
        setSealedResult(null);
      },
    }),
    [currency, rates]
  );

  const handleSelectAsset = (asset: GiftAsset) => {
    setSelectedMint(asset.mint);
    setRiskAcknowledged(false);
    setSealActionError(null);
    setSealedResult(null);
  };

  const displayedAssets = useMemo<GiftAsset[]>(() => {
    if (searchQuery.trim()) return searchResults;
    if (activeTab === "rwa") {
      return curatedAssets.filter(
        (a) => a.category === "rwa-gold" || a.category === "rwa-stock"
      );
    }
    if (activeTab === "favorites") {
      return curatedAssets.filter(
        (a) => a.category === "solana-staple" || a.category === "community"
      );
    }
    if (
      activeTab === "trending" ||
      activeTab === "new-pools" ||
      activeTab === "megafilter"
    ) {
      return discoverCache[activeTab] ?? [];
    }
    return curatedAssets;
  }, [activeTab, curatedAssets, discoverCache, searchQuery, searchResults]);

  const isShelfLoading =
    (Boolean(searchQuery.trim()) && searchLoading) ||
    ((activeTab === "rwa" || activeTab === "favorites") && curatedLoading) ||
    ((activeTab === "trending" ||
      activeTab === "new-pools" ||
      activeTab === "megafilter") &&
      discoverLoading);

  const activeAsset = evaluation?.asset ?? null;
  const activeSeal = evaluation?.seal ?? null;
  const isHoldVerdict = activeSeal?.verdict === "hold";
  const computedTokenQty = computeTokenAmountFromUsd(
    amountUsd,
    activeAsset?.priceUsd
  );

  const presetAmounts = getPresetFiatAmounts(currency);
  const currentOccasionMeta = getOccasionMeta(occasion);
  const showProMegafilter = curatedMeta?.tier === "pro";

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  const handleDownloadQrSvg = () => {
    const svgEl = qrContainerRef.current?.querySelector("svg");
    if (!svgEl) return;
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([serialized], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sunwrap-${(activeAsset?.symbol || "gift").toLowerCase()}-qr.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSealAndCreate = async () => {
    setSealActionError(null);

    if (!activeAsset) {
      setSealActionError(
        "Wait for the live token price to finish loading before sealing."
      );
      return;
    }

    if (isHoldVerdict && delivery === "magic-claim" && !riskAcknowledged) {
      setSealActionError(
        "Please confirm you understand the Hold Seal risks, or pick a Gift-Safe token instead."
      );
      return;
    }

    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "http://localhost:3000";
    const createdAt = new Date().toISOString();
    const safeTo = cleanCopy(toName.trim() || "Friend");
    const safeFrom = cleanCopy(fromName.trim() || "Someone thoughtful");
    const safeMsg = cleanCopy(
      message.trim() || currentOccasionMeta.starterNotes[0].text
    );

    // Option 2: Zero-wallet Live Preview Link
    if (delivery === "preview") {
      const url = buildEnvelopeUrl(origin, {
        id: makeEnvelopeId("prev"),
        occasion,
        toName: safeTo,
        fromName: safeFrom,
        message: safeMsg,
        mint: activeAsset.mint,
        symbol: activeAsset.symbol,
        decimals: activeAsset.decimals,
        tokenAmount:
          computedTokenQty !== null ? computedTokenQty.toFixed(6) : undefined,
        fiatCurrency: currency,
        fiatAmount: parsedFiatAmount,
        mode: "preview",
        createdAt,
      });
      setSealedResult({
        delivery: "preview",
        giftUrl: url,
        createdAt,
      });
      return;
    }

    // Option 3: Solana Pay QR
    if (delivery === "solana-pay") {
      const trimmedRecipient = solanaPayRecipient.trim();
      const targetAddress = isValidSolanaAddress(trimmedRecipient)
        ? trimmedRecipient
        : publicKey?.toBase58() || createEphemeralEnvelope().pubkey;

      if (trimmedRecipient && !isValidSolanaAddress(trimmedRecipient)) {
        setSealActionError(
          "Please enter a valid Solana address for the Solana Pay recipient, or leave blank to use your connected wallet."
        );
        return;
      }

      const uri = buildSolanaPayUri({
        recipient: targetAddress,
        amount:
          computedTokenQty !== null && computedTokenQty > 0
            ? Number(computedTokenQty.toFixed(Math.min(activeAsset.decimals, 6)))
            : undefined,
        splTokenMint:
          activeAsset.mint === SOL_MINT ? undefined : activeAsset.mint,
        label: `Sunwrap Gift for ${safeTo}`,
        message: safeMsg.slice(0, 120),
      });

      const previewUrl = buildEnvelopeUrl(origin, {
        id: makeEnvelopeId("pay"),
        occasion,
        toName: safeTo,
        fromName: safeFrom,
        message: safeMsg,
        mint: activeAsset.mint,
        symbol: activeAsset.symbol,
        decimals: activeAsset.decimals,
        fiatCurrency: currency,
        fiatAmount: parsedFiatAmount,
        mode: "solana-pay",
        envelopePubkey: targetAddress,
        createdAt,
      });

      setSealedResult({
        delivery: "solana-pay",
        solanaPayUri: uri,
        giftUrl: previewUrl,
        envelopePubkey: targetAddress,
        createdAt,
      });
      return;
    }

    // Option 4: Shareable X Blink (Solana Actions)
    if (delivery === "blink") {
      const blinkParams = {
        mint: activeAsset.mint,
        to: safeTo,
        from: safeFrom,
        msg: safeMsg,
        occ: occasion,
        amountUsd,
      };
      const blinkUrl = buildDialectBlinkUrl(origin, blinkParams);
      const solanaActionUri = buildSolanaActionUri(origin, blinkParams);
      const actionApiUrl = buildActionApiUrl(origin, blinkParams);
      const previewUrl = buildEnvelopeUrl(origin, {
        id: makeEnvelopeId("blink"),
        occasion,
        toName: safeTo,
        fromName: safeFrom,
        message: safeMsg,
        mint: activeAsset.mint,
        symbol: activeAsset.symbol,
        decimals: activeAsset.decimals,
        fiatCurrency: currency,
        fiatAmount: parsedFiatAmount,
        mode: "preview",
        createdAt,
      });
      setSealedResult({
        delivery: "blink",
        blinkUrl,
        solanaActionUri,
        actionApiUrl,
        giftUrl: previewUrl,
        createdAt,
      });
      return;
    }

    // Option 1: Funded Non-Custodial Magic Claim Envelope (Real Solana Tx!)
    if (!connected || !publicKey) {
      setWalletModalVisible(true);
      return;
    }

    if (computedTokenQty === null || computedTokenQty <= 0) {
      setSealActionError(
        "Cannot compute token quantity without a live USD price for this asset."
      );
      return;
    }

    setSealing(true);
    try {
      const ephemeral = createEphemeralEnvelope();
      const connection = getSolanaConnection("confirmed");
      const rawAmount = toRawTokenAmount(computedTokenQty, activeAsset.decimals);

      if (rawAmount <= BigInt(0)) {
        throw new Error(
          "Gift amount is too small for this token's smallest unit."
        );
      }

      const {
        transaction,
        lastValidBlockHeight,
        resolvedDecimals,
      } = await buildFundEnvelopeTransaction({
        connection,
        payerPubkey: publicKey,
        envelopePubkey: ephemeral.pubkey,
        mint: activeAsset.mint,
        decimals: activeAsset.decimals,
        rawTokenAmount: rawAmount,
        gasStipendLamports:
          activeAsset.mint === SOL_MINT ? 0 : DEFAULT_GAS_STIPEND_LAMPORTS,
        symbol: activeAsset.symbol,
      });

      const signature = await sendTransaction(transaction, connection);

      await confirmSignatureByPolling(connection, signature, {
        lastValidBlockHeight,
      });

      const magicUrl = buildEnvelopeUrl(
        origin,
        {
          id: `env-${ephemeral.pubkey.slice(0, 8)}`,
          occasion,
          toName: safeTo,
          fromName: safeFrom,
          message: safeMsg,
          mint: activeAsset.mint,
          symbol: activeAsset.symbol,
          decimals: resolvedDecimals,
          tokenAmount: formatTokenAmount(computedTokenQty),
          fiatCurrency: currency,
          fiatAmount: parsedFiatAmount,
          mode: "magic-claim",
          envelopePubkey: ephemeral.pubkey,
          txSignature: signature,
          createdAt,
        },
        ephemeral.secretBase58
      );

      setSealedResult({
        delivery: "magic-claim",
        giftUrl: magicUrl,
        envelopePubkey: ephemeral.pubkey,
        txSignature: signature,
        createdAt,
      });
    } catch (err) {
      setSealActionError(
        cleanCopy(
          formatFriendlySolanaError(
            err,
            "Could not fund the gift envelope. Check your wallet balance and try again."
          )
        )
      );
    } finally {
      setSealing(false);
    }
  };

  return (
    <section
      id="wrap"
      className="border-t border-[var(--border-subtle)] py-14 lg:py-20"
    >
      <div className="max-w-[1240px] mx-auto px-5 sm:px-8">
        {/* Stacked Editorial Header (No eyebrow, no split-header!) */}
        <div className="max-w-[58ch] mb-10">
          <h2 className="font-serif text-[28px] sm:text-[34px] font-semibold leading-[1.16] tracking-[-0.02em] text-[var(--ink-primary)]">
            Wrap your own gift
          </h2>
          <p className="mt-2 text-[15.5px] leading-[1.6] text-[var(--ink-secondary)]">
            Pick any verified Solana token, set a local amount, and send a
            sealed card.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-9 lg:gap-10 items-start">
          {/* LEFT WORKBENCH (7 cols) */}
          <div className="lg:col-span-7 space-y-10">
            {/* BEAT 1: Choose the gift */}
            <div className="rounded-[12px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] p-5 sm:p-6 shadow-[var(--shadow-paper-sm)] space-y-5">
              <div>
                <h3 className="font-serif text-[22px] sm:text-[24px] font-semibold leading-[1.22] tracking-[-0.015em] text-[var(--ink-primary)]">
                  Choose the gift
                </h3>
                <p className="text-[13.5px] text-[var(--ink-secondary)] mt-1">
                  Browse live tokenized gold, stocks, and Solana pools, or
                  search any Solana mint address.
                </p>
              </div>

              {/* Category Pills */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {(
                  [
                    { id: "rwa", label: "Tokenized Gold & Stocks" },
                    { id: "favorites", label: "Solana Favorites" },
                    { id: "trending", label: "Trending on Solana" },
                    { id: "new-pools", label: "Fresh New Pools" },
                    ...(showProMegafilter
                      ? [{ id: "megafilter" as const, label: "Analyst Curated" }]
                      : []),
                  ] as { id: ShelfTab; label: string }[]
                ).map((tab) => {
                  const active = !searchQuery.trim() && activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setSearchResults([]);
                        setSearchError(null);
                        setSearchLoading(false);
                        setActiveTab(tab.id);
                        if (
                          tab.id === "trending" ||
                          tab.id === "new-pools" ||
                          tab.id === "megafilter"
                        ) {
                          void fetchDiscovery(tab.id);
                        }
                      }}
                      className={`rounded-full px-3.5 py-2 min-h-[38px] text-[13px] font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)] ${
                        active
                          ? "bg-[var(--ink-primary)] text-[var(--ink-on-accent)]"
                          : "bg-[var(--bg-linen)] text-[var(--ink-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-input)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Universal Live Search Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor="studio-token-search"
                  className="block text-[13px] font-semibold text-[var(--ink-primary)]"
                >
                  Search any Solana token by name, symbol, or mint address
                </label>
                <div className="relative">
                  <Search
                    size={16}
                    strokeWidth={1.5}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)]"
                  />
                  <input
                    id="studio-token-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSearchQuery(next);
                      if (!next.trim()) {
                        setSearchResults([]);
                        setSearchError(null);
                        setSearchLoading(false);
                      }
                    }}
                    placeholder="Try GLDx, NVDAx, BONK, JUP, or paste a Solana address"
                    className="w-full rounded-[8px] border border-[var(--border-input)] bg-[var(--surface-parchment)] pl-10 pr-4 py-2.5 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)]"
                  />
                </div>
              </div>

              {/* Shelf Error Notice */}
              {(curatedError || discoverError || searchError) && (
                <div className="rounded-[8px] border border-[var(--seal-amber-wax)] bg-[var(--seal-amber-bg)] px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <p className="text-[12.5px] text-[var(--seal-amber-ink)]">
                    Live market data is taking a moment to refresh.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        activeTab === "trending" ||
                        activeTab === "new-pools" ||
                        activeTab === "megafilter"
                      ) {
                        void fetchDiscovery(activeTab, true);
                      } else {
                        void fetchCurated();
                      }
                    }}
                    className="rounded-full border border-[var(--seal-amber-rim)] bg-[var(--surface-parchment)] px-3 py-1 text-[12px] font-semibold text-[var(--seal-amber-ink)] cursor-pointer whitespace-nowrap"
                  >
                    Try again
                  </button>
                </div>
              )}

              {/* Asset Picker Grid (2-col on sm+, 1-col on mobile) */}
              {isShelfLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-linen)]/60 p-3.5 h-[82px] animate-pulse"
                    />
                  ))}
                </div>
              ) : displayedAssets.length === 0 ? (
                <div className="rounded-[12px] border border-dashed border-[var(--border-paper)] bg-[var(--bg-linen)]/50 px-4 py-6 text-center">
                  <p className="text-[13.5px] text-[var(--ink-secondary)]">
                    {searchQuery.trim()
                      ? "No Solana tokens matched that search. Try a ticker like JUP, BONK, or paste a full Solana address."
                      : "No live pools returned for this filter right now. Try refreshing or pick another category."}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-0.5">
                  {displayedAssets.slice(0, 14).map((asset) => {
                    const isSelected = asset.mint === selectedMint;
                    const change = asset.priceChange24h;
                    return (
                      <button
                        key={`${asset.mint}-${asset.poolAddress || "base"}`}
                        type="button"
                        onClick={() => handleSelectAsset(asset)}
                        className={`text-left rounded-[12px] p-3.5 border transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)] ${
                          isSelected
                            ? "bg-[var(--bg-linen)] border-[var(--wax-terracotta)] ring-1 ring-[var(--wax-terracotta)]/30"
                            : "bg-[var(--surface-parchment)] border-[var(--border-subtle)] hover:border-[var(--border-input)] hover:bg-[var(--bg-linen)]/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TokenAvatar
                              logoUrl={asset.logoUrl}
                              symbol={asset.symbol}
                              name={asset.name}
                              size={32}
                            />
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                                {asset.name}
                              </p>
                              <p className="text-[11.5px] text-[var(--ink-muted)] truncate">
                                {asset.symbol} ·{" "}
                                {getAssetCategoryLabel(
                                  asset.category,
                                  asset.isRwa
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p className="text-[13px] font-semibold text-[var(--ink-primary)] tabular-nums">
                              {formatUsdPrice(asset.priceUsd)}
                            </p>
                            {change !== null && Number.isFinite(change) && (
                              <p
                                className="text-[11.5px] font-semibold tabular-nums"
                                style={{
                                  color:
                                    change >= 0
                                      ? "var(--seal-emerald)"
                                      : "var(--wax-terracotta)",
                                }}
                              >
                                {formatSignedPercent(change)}
                              </p>
                            )}
                          </div>
                        </div>

                        {asset.isRwa &&
                        asset.rwaUnderlyingPriceUsd &&
                        asset.rwaUnderlyingPriceUsd > 0 ? (
                          <p className="mt-2 text-[11px] text-[var(--ink-muted)] tabular-nums">
                            Spot parity reference:{" "}
                            {formatUsdPrice(asset.rwaUnderlyingPriceUsd)} (CoinGecko RWA)
                          </p>
                        ) : asset.liquidityUsd ? (
                          <p className="mt-2 text-[11px] text-[var(--ink-muted)] tabular-nums">
                            Pool liquidity: {formatCompactUsd(asset.liquidityUsd)}
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Live Gift-Safe Seal Feedback Bar for Selected Token */}
              <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <GiftSafeSealPill
                      verdict={activeSeal?.verdict}
                      loading={evalLoading && !activeSeal}
                      onClick={
                        evaluation
                          ? () => onOpenReceipt(evaluation, amountUsd)
                          : undefined
                      }
                    />
                    {activeSeal && (
                      <span className="text-[13px] text-[var(--ink-secondary)]">
                        {cleanCopy(activeSeal.headline)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Protective Crimson Hold Seal Notice */}
                {isHoldVerdict && activeSeal && (
                  <div className="rounded-[12px] border border-[var(--seal-crimson-wax)] bg-[var(--seal-crimson-bg)] p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <ShieldAlert
                        size={18}
                        strokeWidth={1.6}
                        className="text-[var(--seal-crimson-ink)] shrink-0 mt-0.5"
                      />
                      <div className="space-y-1 text-[13px] leading-[1.5]">
                        <p className="font-semibold text-[var(--seal-crimson-ink)]">
                          Hold before wrapping {activeAsset?.symbol || "this token"}
                        </p>
                        <p className="text-[var(--ink-secondary)]">
                          {cleanCopy(activeSeal.summary)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-start gap-2 text-[12.5px] text-[var(--ink-primary)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={riskAcknowledged}
                          onChange={(e) => setRiskAcknowledged(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-[var(--seal-crimson-wax)] rounded cursor-pointer"
                        />
                        <span>
                          I understand the risks and still want to wrap this
                        </span>
                      </label>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMint(DEFAULT_SAFE_GOLD_MINT);
                          setRiskAcknowledged(false);
                          setSearchQuery("");
                          setActiveTab("rwa");
                        }}
                        className="rounded-full border border-[var(--seal-crimson-wax)] bg-[var(--surface-parchment)] px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--seal-crimson-ink)] hover:bg-[var(--bg-linen)] whitespace-nowrap cursor-pointer"
                      >
                        Pick a Gift-Safe alternative
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-[11.5px] text-[var(--ink-muted)]">
                  Data provided by{" "}
                  <a
                    href="https://www.coingecko.com/en/api/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
                  >
                    CoinGecko API
                  </a>{" "}
                  &amp;{" "}
                  <a
                    href="https://www.geckoterminal.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
                  >
                    GeckoTerminal
                  </a>
                  .
                </p>
              </div>
            </div>

            {/* BEAT 2: Personalize the card */}
            <div className="rounded-[12px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] p-5 sm:p-6 shadow-[var(--shadow-paper-sm)] space-y-6">
              <h3 className="font-serif text-[22px] sm:text-[24px] font-semibold leading-[1.22] tracking-[-0.015em] text-[var(--ink-primary)]">
                Personalize the card
              </h3>

              {/* Gift Amount & Local Currency */}
              <div className="space-y-2.5">
                <label
                  htmlFor="studio-gift-amount"
                  className="block text-[13px] font-semibold text-[var(--ink-primary)]"
                >
                  Gift amount
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  {presetAmounts.map((amt) => {
                    const isActive = Number(fiatAmountInput) === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setFiatAmountInput(String(amt))}
                        className={`rounded-full px-3.5 py-2 min-h-[40px] text-[13px] font-semibold tabular-nums whitespace-nowrap transition-all cursor-pointer ${
                          isActive
                            ? "bg-[var(--ink-primary)] text-[var(--ink-on-accent)]"
                            : "bg-[var(--bg-linen)] border border-[var(--border-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-input)]"
                        }`}
                      >
                        {formatFiat(amt, currency, {
                          stripWholeDecimals: true,
                        })}
                      </button>
                    );
                  })}

                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <input
                      id="studio-gift-amount"
                      type="number"
                      min="1"
                      step="any"
                      value={fiatAmountInput}
                      onChange={(e) => setFiatAmountInput(e.target.value)}
                      className="w-full rounded-[8px] border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3 py-2 text-[14px] font-semibold text-[var(--ink-primary)] tabular-nums focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)]"
                    />
                    <select
                      aria-label="Gift fiat currency"
                      value={currency}
                      onChange={(e) =>
                        setCurrency(e.target.value as FiatCurrency)
                      }
                      className="rounded-[8px] border border-[var(--border-input)] bg-[var(--surface-parchment)] px-2.5 py-2 text-[13.5px] font-semibold text-[var(--ink-primary)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)]"
                    >
                      {FIAT_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code.toUpperCase()}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <p className="text-[12.5px] text-[var(--ink-muted)] tabular-nums">
                  {activeAsset && computedTokenQty !== null ? (
                    <>
                      Approx.{" "}
                      <strong className="font-semibold text-[var(--ink-secondary)]">
                        {formatTokenAmount(computedTokenQty, activeAsset.symbol)}
                      </strong>{" "}
                      at {formatUsdPrice(activeAsset.priceUsd)} USD via CoinGecko
                      {currency !== "usd" ? ` (approx. $${amountUsd.toFixed(2)} USD)` : ""}
                    </>
                  ) : (
                    "Calculating live token conversion via CoinGecko..."
                  )}
                </p>
              </div>

              {/* 5 Tactile Occasion Stationery Cards */}
              <div className="space-y-2.5">
                <span className="block text-[13px] font-semibold text-[var(--ink-primary)]">
                  Stationery theme
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {OCCASION_LIST.map((occ) => {
                    const active = occasion === occ.id;
                    return (
                      <button
                        key={occ.id}
                        type="button"
                        data-occasion={occ.id}
                        onClick={() => {
                          setOccasion(occ.id);
                          const isDefaultPreviousNote = OCCASION_LIST.some((o) =>
                            o.starterNotes.some((n) => n.text === message)
                          );
                          if (isDefaultPreviousNote || !message.trim()) {
                            setMessage(occ.starterNotes[0].text);
                          }
                        }}
                        className={`rounded-[12px] p-2.5 border text-left transition-all duration-150 flex flex-col items-center gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)] ${
                          active
                            ? "border-[var(--wax-terracotta)] ring-1 ring-[var(--wax-terracotta)]/30 bg-[var(--bg-linen)]"
                            : "border-[var(--border-subtle)] bg-[var(--surface-parchment)] hover:border-[var(--border-input)]"
                        }`}
                      >
                        <div
                          className="w-full h-1.5 rounded-full"
                          style={{ backgroundColor: occ.trimHex }}
                          aria-hidden="true"
                        />
                        <PostageStamp occasion={occ.id} size="sm" />
                        <span className="text-[12px] font-semibold text-[var(--ink-primary)] text-center leading-tight">
                          {occ.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* To / From & Warm Personal Note */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="studio-to-name"
                    className="block text-[13px] font-semibold text-[var(--ink-primary)]"
                  >
                    Recipient name
                  </label>
                  <input
                    id="studio-to-name"
                    type="text"
                    maxLength={60}
                    value={toName}
                    onChange={(e) => setToName(e.target.value)}
                    placeholder="Maya"
                    className="w-full rounded-[8px] border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="studio-from-name"
                    className="block text-[13px] font-semibold text-[var(--ink-primary)]"
                  >
                    Your name
                  </label>
                  <input
                    id="studio-from-name"
                    type="text"
                    maxLength={60}
                    value={fromName}
                    onChange={(e) => setFromName(e.target.value)}
                    placeholder="Alex"
                    className="w-full rounded-[8px] border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3.5 py-2.5 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)]"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="studio-personal-note"
                    className="text-[13px] font-semibold text-[var(--ink-primary)]"
                  >
                    Personal note
                  </label>
                  <span className="text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                    {message.length}/180
                  </span>
                </div>
                <textarea
                  id="studio-personal-note"
                  rows={3}
                  maxLength={180}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write a warm note for the inside of the card..."
                  className="w-full rounded-[8px] border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3.5 py-2.5 text-[14px] leading-[1.55] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)] resize-none"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11.5px] text-[var(--ink-muted)] mr-1">
                    Starter notes:
                  </span>
                  {currentOccasionMeta.starterNotes.map((starter) => (
                    <button
                      key={starter.label}
                      type="button"
                      onClick={() => setMessage(starter.text)}
                      className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-linen)] px-3 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-input)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
                    >
                      {starter.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Mobile Preview Toggle (prevents endless scroll on < lg) */}
            <div className="lg:hidden">
              <button
                type="button"
                onClick={() => setMobilePreviewVisible((v) => !v)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] px-4 py-3 text-[13.5px] font-semibold text-[var(--ink-primary)] cursor-pointer"
              >
                <Eye size={16} strokeWidth={1.5} />
                <span>
                  {mobilePreviewVisible
                    ? "Hide live envelope preview"
                    : "Preview your envelope"}
                </span>
              </button>
              {mobilePreviewVisible && (
                <div className="mt-4 rounded-[16px] bg-[var(--bg-linen-tray)]/75 border border-[var(--border-subtle)] p-4">
                  <GiftEnvelope
                    occasion={occasion}
                    toName={toName}
                    fromName={fromName}
                    message={message}
                    amountUsd={amountUsd}
                    fiatCurrency={currency}
                    fiatRates={rates}
                    evaluation={evaluation}
                    loading={evalLoading}
                    error={evalError}
                    onRetry={() =>
                      void evaluateSelectedToken(selectedMint, amountUsd)
                    }
                    unwrapped={previewOpen}
                    onUnwrappedChange={setPreviewOpen}
                    onInspectReceipt={
                      evaluation
                        ? () => onOpenReceipt(evaluation, amountUsd)
                        : undefined
                    }
                    compact
                  />
                </div>
              )}
            </div>

            {/* BEAT 3: Seal and send */}
            <div className="rounded-[12px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] p-5 sm:p-6 shadow-[var(--shadow-paper-sm)] space-y-5">
              <div>
                <h3 className="font-serif text-[22px] sm:text-[24px] font-semibold leading-[1.22] tracking-[-0.015em] text-[var(--ink-primary)]">
                  Seal and send
                </h3>
                <p className="text-[13.5px] text-[var(--ink-secondary)] mt-1">
                  Fund a real non-custodial Solana Magic Claim Link, or create a
                  zero-wallet preview or Blink.
                </p>
              </div>

              {/* 4 Delivery Method Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      id: "magic-claim",
                      title: "Magic Claim Link",
                      badge: "Recommended",
                      desc: "Fund once with your wallet. Includes a 0.003 SOL gas stipend so your recipient claims with zero gas.",
                      icon: Gift,
                    },
                    {
                      id: "preview",
                      title: "Live Preview Link",
                      badge: "No wallet needed",
                      desc: "Generate a shareable /gift link with live CoinGecko prices and Evidence Receipt.",
                      icon: Sparkles,
                    },
                    {
                      id: "solana-pay",
                      title: "Solana Pay QR",
                      badge: "Mobile wallets",
                      desc: "Scannable Solana Pay QR code for Phantom, Solflare, or Backpack.",
                      icon: QrCode,
                    },
                    {
                      id: "blink",
                      title: "Shareable X Blink",
                      badge: "Solana Action",
                      desc: "Interactive Solana Action card & shareable Blink backed by /api/actions/gift.",
                      icon: Share2,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = delivery === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setDelivery(item.id);
                        setSealActionError(null);
                      }}
                      className={`text-left rounded-[12px] p-4 border transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)] ${
                        active
                          ? "bg-[var(--bg-linen)] border-[var(--wax-terracotta)] ring-1 ring-[var(--wax-terracotta)]/30"
                          : "bg-[var(--surface-parchment)] border-[var(--border-subtle)] hover:border-[var(--border-input)]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[var(--ink-primary)]">
                          <Icon
                            size={16}
                            strokeWidth={1.5}
                            className={
                              active
                                ? "text-[var(--wax-terracotta)]"
                                : "text-[var(--ink-secondary)]"
                            }
                          />
                          <span>{item.title}</span>
                        </span>
                        <span className="rounded-full bg-[var(--surface-parchment)] border border-[var(--border-subtle)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--ink-muted)]">
                          {item.badge}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[12.5px] leading-[1.45] text-[var(--ink-secondary)]">
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Optional Recipient Address for Solana Pay QR */}
              {delivery === "solana-pay" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="solana-pay-recipient"
                    className="block text-[13px] font-semibold text-[var(--ink-primary)]"
                  >
                    Recipient Solana address (optional)
                  </label>
                  <input
                    id="solana-pay-recipient"
                    type="text"
                    value={solanaPayRecipient}
                    onChange={(e) => setSolanaPayRecipient(e.target.value)}
                    placeholder={
                      publicKey
                        ? `Defaults to ${truncateAddress(publicKey.toBase58(), 6)}`
                        : "Paste a Solana address, or leave blank for a fresh envelope address"
                    }
                    className="w-full rounded-[8px] border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3.5 py-2.5 font-mono text-[13px] text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)]"
                  />
                </div>
              )}

              {/* Inline Error */}
              {sealActionError && (
                <div className="rounded-[8px] border border-[var(--seal-crimson-wax)] bg-[var(--seal-crimson-bg)] px-3.5 py-2.5 text-[13px] text-[var(--seal-crimson-ink)] flex items-start gap-2">
                  <AlertTriangle
                    size={16}
                    strokeWidth={1.6}
                    className="shrink-0 mt-0.5"
                  />
                  <span>{sealActionError}</span>
                </div>
              )}

              {/* Primary Submit CTA */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={
                    sealing ||
                    (isHoldVerdict &&
                      delivery === "magic-claim" &&
                      !riskAcknowledged)
                  }
                  onClick={() => void handleSealAndCreate()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[var(--wax-terracotta)] hover:bg-[var(--wax-terracotta-hover)] disabled:opacity-55 disabled:cursor-not-allowed text-[var(--ink-on-accent)] px-6 py-3 min-h-[48px] text-[14px] font-semibold whitespace-nowrap transition-all duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
                >
                  {delivery === "magic-claim" && !connected ? (
                    <>
                      <Wallet size={16} strokeWidth={1.5} />
                      <span>Connect wallet to fund &amp; seal</span>
                    </>
                  ) : sealing ? (
                    <span>Sealing on Solana...</span>
                  ) : delivery === "magic-claim" ? (
                    <span>Fund &amp; seal Magic Claim Link</span>
                  ) : delivery === "preview" ? (
                    <span>Create Live Preview Link</span>
                  ) : delivery === "solana-pay" ? (
                    <span>Generate Solana Pay QR</span>
                  ) : (
                    <span>Create Shareable X Blink</span>
                  )}
                </button>

                {evaluation && (
                  <button
                    type="button"
                    onClick={() => onOpenReceipt(evaluation, amountUsd)}
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer whitespace-nowrap"
                  >
                    <FileText size={15} strokeWidth={1.5} />
                    <span>Inspect CoinGecko receipt</span>
                  </button>
                )}
              </div>

              {/* SEALED HANDOFF PANEL */}
              {sealedResult && (
                <div className="mt-5 rounded-[12px] border border-[var(--seal-emerald)]/40 bg-[var(--bg-linen)] p-5 space-y-4">
                  <div className="flex items-center gap-2 text-[var(--seal-emerald)]">
                    <CheckCircle2 size={18} strokeWidth={1.6} />
                    <p className="text-[14.5px] font-semibold">
                      {sealedResult.delivery === "magic-claim"
                        ? "Envelope funded & sealed on Solana!"
                        : sealedResult.delivery === "preview"
                          ? "Live Preview envelope ready to share"
                          : sealedResult.delivery === "solana-pay"
                            ? "Solana Pay QR code ready"
                            : "Shareable Solana Action Blink ready"}
                    </p>
                  </div>

                  {/* Secret-in-Hash Security Warning for Magic Claim */}
                  {sealedResult.delivery === "magic-claim" && (
                    <div className="rounded-[8px] border border-[var(--seal-amber-wax)] bg-[var(--seal-amber-bg)] px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-[var(--seal-amber-ink)]">
                      <strong>Save this link now:</strong> The claim key lives
                      strictly in the <code className="font-mono">#claim=</code>{" "}
                      fragment and is never sent to Sunwrap servers. Anyone with
                      this link can unwrap and claim the gift.
                    </div>
                  )}

                  {/* Primary Shareable Link Row */}
                  {sealedResult.giftUrl && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="sealed-gift-link"
                        className="block text-[12px] font-semibold text-[var(--ink-secondary)]"
                      >
                        {sealedResult.delivery === "magic-claim"
                          ? "Magic Claim Link (send privately to your recipient)"
                          : "Recipient Unwrap Link"}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="sealed-gift-link"
                          type="text"
                          readOnly
                          value={sealedResult.giftUrl}
                          className="flex-1 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)] px-3 py-2 font-mono text-[12px] text-[var(--ink-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void copyText("giftUrl", sealedResult.giftUrl!)
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] px-4 py-2 min-h-[38px] text-[12.5px] font-semibold text-[var(--ink-primary)] whitespace-nowrap cursor-pointer"
                        >
                          {copiedField === "giftUrl" ? (
                            <>
                              <Check
                                size={14}
                                strokeWidth={1.7}
                                className="text-[var(--seal-emerald)]"
                              />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={14} strokeWidth={1.5} />
                              <span>Copy link</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Interactive Blink Card URL Row */}
                  {sealedResult.blinkUrl && (
                    <div className="space-y-2">
                      <label
                        htmlFor="sealed-blink-link"
                        className="block text-[12px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Interactive Solana Action card &amp; shareable Blink (/blink)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="sealed-blink-link"
                          type="text"
                          readOnly
                          value={sealedResult.blinkUrl}
                          className="flex-1 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)] px-3 py-2 font-mono text-[12px] text-[var(--ink-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void copyText("blinkUrl", sealedResult.blinkUrl!)
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] px-4 py-2 min-h-[38px] text-[12.5px] font-semibold text-[var(--ink-primary)] whitespace-nowrap cursor-pointer"
                        >
                          {copiedField === "blinkUrl" ? (
                            <>
                              <Check
                                size={14}
                                strokeWidth={1.7}
                                className="text-[var(--seal-emerald)]"
                              />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={14} strokeWidth={1.5} />
                              <span>Copy Blink</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Canonical solana-action: URI Row */}
                  {sealedResult.solanaActionUri && (
                    <div className="space-y-2">
                      <label
                        htmlFor="sealed-action-uri"
                        className="block text-[12px] font-semibold text-[var(--ink-secondary)]"
                      >
                        Canonical solana-action: URI (Phantom, Backpack, Solflare)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="sealed-action-uri"
                          type="text"
                          readOnly
                          value={sealedResult.solanaActionUri}
                          className="flex-1 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)] px-3 py-2 font-mono text-[12px] text-[var(--ink-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              "solanaActionUri",
                              sealedResult.solanaActionUri!
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] px-4 py-2 min-h-[38px] text-[12.5px] font-semibold text-[var(--ink-primary)] whitespace-nowrap cursor-pointer"
                        >
                          {copiedField === "solanaActionUri" ? (
                            <>
                              <Check
                                size={14}
                                strokeWidth={1.7}
                                className="text-[var(--seal-emerald)]"
                              />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Link2 size={14} strokeWidth={1.5} />
                              <span>Copy URI</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* QR Code Frame (Magic Claim & Solana Pay) */}
                  {(sealedResult.delivery === "magic-claim" ||
                    sealedResult.delivery === "solana-pay") && (
                    <div className="flex flex-col sm:flex-row items-center gap-4 rounded-[12px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] p-4">
                      <div
                        ref={qrContainerRef}
                        className="rounded-[8px] bg-white p-3 border border-[var(--border-subtle)] shrink-0"
                      >
                        <QRCodeSVG
                          value={
                            sealedResult.solanaPayUri ||
                            sealedResult.giftUrl ||
                            ""
                          }
                          size={148}
                          level="M"
                          fgColor="#231B15"
                          bgColor="#FFFFFF"
                        />
                      </div>
                      <div className="space-y-2.5 text-center sm:text-left">
                        <p className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                          {sealedResult.delivery === "solana-pay"
                            ? "Scan with Phantom, Solflare, or Backpack"
                            : "Scan to unwrap this Magic Claim Envelope"}
                        </p>
                        <p className="text-[12px] text-[var(--ink-muted)]">
                          {sealedResult.delivery === "solana-pay"
                            ? "Encodes a standard Solana Pay transfer URI with live token amount."
                            : "Print on a physical card or text the QR image directly."}
                        </p>
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                          <button
                            type="button"
                            onClick={handleDownloadQrSvg}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink-primary)] cursor-pointer"
                          >
                            <Download size={13} strokeWidth={1.5} />
                            <span>Download QR</span>
                          </button>
                          {sealedResult.solanaPayUri && (
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(
                                  "solanaPayUri",
                                  sealedResult.solanaPayUri!
                                )
                              }
                              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-linen)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                            >
                              <Link2 size={13} strokeWidth={1.5} />
                              <span>
                                {copiedField === "solanaPayUri"
                                  ? "Copied URI"
                                  : "Copy Solana Pay URI"}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Action Links Row */}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    {sealedResult.giftUrl && (
                      <Link
                        href={sealedResult.giftUrl.replace(
                          typeof window !== "undefined"
                            ? window.location.origin
                            : "",
                          ""
                        )}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] text-[var(--ink-on-accent)] px-4 py-2 text-[12.5px] font-semibold whitespace-nowrap hover:opacity-90 transition-opacity"
                      >
                        <span>Open recipient view</span>
                        <ExternalLink size={13} strokeWidth={1.5} />
                      </Link>
                    )}

                    {sealedResult.blinkUrl && (
                      <Link
                        href={sealedResult.blinkUrl.replace(
                          typeof window !== "undefined"
                            ? window.location.origin
                            : "",
                          ""
                        )}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] px-4 py-2 text-[12.5px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-linen-tray)] whitespace-nowrap"
                      >
                        <span>Open Live Blink Card</span>
                        <ExternalLink size={13} strokeWidth={1.5} />
                      </Link>
                    )}

                    {sealedResult.txSignature && (
                      <a
                        href={`https://solscan.io/tx/${sealedResult.txSignature}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-parchment)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap"
                      >
                        <span>View on Solscan</span>
                        <ExternalLink size={13} strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT STICKY LIVE ENVELOPE PREVIEW (5 cols on desktop) */}
          <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-24 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-semibold text-[var(--ink-secondary)]">
                Live stationery preview
              </span>
              <div
                className="inline-flex rounded-full bg-[var(--bg-linen-tray)] p-1 border border-[var(--border-subtle)]"
                role="tablist"
                aria-label="Envelope preview mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!previewOpen}
                  onClick={() => setPreviewOpen(false)}
                  className={`rounded-full px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                    !previewOpen
                      ? "bg-[var(--surface-parchment)] text-[var(--ink-primary)] shadow-2xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Sealed envelope
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewOpen}
                  onClick={() => setPreviewOpen(true)}
                  className={`rounded-full px-3 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                    previewOpen
                      ? "bg-[var(--surface-parchment)] text-[var(--ink-primary)] shadow-2xs"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Opened card
                </button>
              </div>
            </div>

            <div className="rounded-[16px] bg-[var(--bg-linen-tray)]/75 border border-[var(--border-subtle)] p-5 shadow-[var(--shadow-paper-sm)]">
              <GiftEnvelope
                occasion={occasion}
                toName={toName}
                fromName={fromName}
                message={message}
                amountUsd={amountUsd}
                fiatCurrency={currency}
                fiatRates={rates}
                evaluation={evaluation}
                loading={evalLoading}
                error={evalError}
                onRetry={() =>
                  void evaluateSelectedToken(selectedMint, amountUsd)
                }
                unwrapped={previewOpen}
                onUnwrappedChange={setPreviewOpen}
                onInspectReceipt={
                  evaluation
                    ? () => onOpenReceipt(evaluation, amountUsd)
                    : undefined
                }
                sealedHint="Updates live as you type. Tap the wax seal to peek inside."
                compact
              />
            </div>

            <p className="text-[12px] text-[var(--ink-muted)] text-center">
              Live prices &amp; safety data by{" "}
              <a
                href="https://www.coingecko.com/en/api/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
              >
                CoinGecko API
              </a>{" "}
              &amp;{" "}
              <a
                href="https://www.geckoterminal.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-[var(--border-paper)] underline-offset-2 hover:text-[var(--ink-primary)]"
              >
                GeckoTerminal
              </a>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
