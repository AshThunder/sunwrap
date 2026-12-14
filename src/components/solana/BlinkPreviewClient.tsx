"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import type { ActionGetResponse, LinkedAction } from "@solana/actions";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  Keypair,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  ExternalLink,
  FlaskConical,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { SOL_MINT } from "@/lib/curated-gifts";
import {
  buildActionApiUrl,
  buildDialectBlinkUrl,
  buildSolanaActionUri,
  isValidSolanaAddress,
  truncateAddress,
} from "@/lib/solana-envelope";
import {
  base64ToUint8Array,
  confirmSignatureByPolling,
  formatFriendlySolanaError,
  getSolanaConnection,
} from "@/lib/solana-tx";
import type { EnvelopeOccasion } from "@/lib/types";

const DEFAULT_BLINK_MINT = "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re"; // GLDx
const MEMO_PROGRAM_ADDRESS = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

const QUICK_BLINK_PRESETS = [
  {
    mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re",
    symbol: "GLDx",
    label: "Gold xStock (Token-2022)",
  },
  {
    mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    symbol: "NVDAx",
    label: "NVIDIA xStock",
  },
  {
    mint: SOL_MINT,
    symbol: "SOL",
    label: "Native SOL + Memo",
  },
  {
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    symbol: "BONK",
    label: "BONK (SPL)",
  },
] as const;

const KNOWN_SOLANA_PROGRAMS: Record<string, string> = {
  "11111111111111111111111111111111": "System Program",
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "SPL Token Program",
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: "Token-2022 Program",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "Associated Token Account",
  MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: "SPL Memo Program",
  ComputeBudget111111111111111111111111111111: "Compute Budget Program",
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: "Jupiter Aggregator v6",
};

const VALID_OCCASIONS = new Set<EnvelopeOccasion>([
  "holiday",
  "birthday",
  "thank-you",
  "lucky",
  "milestone",
]);

const emptySubscribe = () => () => {};
const getClientOrigin = () =>
  typeof window !== "undefined" && window.location?.origin
    ? window.location.origin
    : process.env.NEXT_PUBLIC_APP_URL || "https://sunwrap.vercel.app";
const getServerOrigin = () =>
  process.env.NEXT_PUBLIC_APP_URL || "https://sunwrap.vercel.app";

interface BlinkPreviewClientProps {
  initialSearchParams: Record<string, string>;
}

interface LiveActionGetCheck {
  status: number;
  ok: boolean;
  latencyMs: number;
  headers: {
    actionVersion: string | null;
    blockchainIds: string | null;
    corsOrigin: string | null;
    corsMethods: string | null;
    contentType: string | null;
  };
  payload: ActionGetResponse | null;
  rawJson: string;
  errorMessage: string | null;
  fetchedAt: string;
}

interface LiveActionsJsonCheck {
  status: number;
  ok: boolean;
  rawJson: string;
  ruleCount: number;
}

interface DecodedInstructionSummary {
  index: number;
  programId: string;
  programName: string;
  memoText?: string;
}

interface InspectedTransactionResult {
  mode: "simulated" | "wallet";
  httpStatus: number;
  latencyMs: number;
  actionVersion: string | null;
  postUrl: string;
  senderPubkey: string;
  recipientPubkey: string;
  amountUsd: string;
  message: string;
  base64Transaction: string;
  byteLength: number;
  txFormat: "VersionedTransaction (v0)" | "Legacy Transaction";
  feePayer: string;
  recentBlockhash: string;
  addressLookupTableCount: number;
  instructions: DecodedInstructionSummary[];
  hasJupiterSwap: boolean;
  hasMemo: boolean;
  hasAtaCreate: boolean;
  hasToken2022: boolean;
  submittedSignature?: string;
  confirmationState?: "submitting" | "confirming" | "confirmed";
}

function getProgramLabel(programId: string): string {
  return KNOWN_SOLANA_PROGRAMS[programId] ?? `Program ${truncateAddress(programId, 4)}`;
}

function inspectSerializedTransaction(base64Tx: string): {
  txToSend: Transaction | VersionedTransaction;
  byteLength: number;
  txFormat: "VersionedTransaction (v0)" | "Legacy Transaction";
  feePayer: string;
  recentBlockhash: string;
  addressLookupTableCount: number;
  instructions: DecodedInstructionSummary[];
  hasJupiterSwap: boolean;
  hasMemo: boolean;
  hasAtaCreate: boolean;
  hasToken2022: boolean;
} {
  const rawBytes = base64ToUint8Array(base64Tx);
  const versioned = VersionedTransaction.deserialize(rawBytes);

  const instructions: DecodedInstructionSummary[] = [];
  let feePayer = "";
  let recentBlockhash = "";
  let addressLookupTableCount = 0;
  let txFormat: "VersionedTransaction (v0)" | "Legacy Transaction" =
    "VersionedTransaction (v0)";
  let txToSend: Transaction | VersionedTransaction = versioned;

  if (versioned.version === "legacy") {
    const legacyTx = Transaction.from(rawBytes);
    txToSend = legacyTx;
    txFormat = "Legacy Transaction";
    feePayer = legacyTx.feePayer?.toBase58() ?? "";
    recentBlockhash = legacyTx.recentBlockhash ?? "";
    addressLookupTableCount = 0;

    legacyTx.instructions.forEach((ix, index) => {
      const programId = ix.programId.toBase58();
      let memoText: string | undefined;
      if (programId === MEMO_PROGRAM_ADDRESS) {
        try {
          memoText = new TextDecoder().decode(ix.data);
        } catch {
          memoText = undefined;
        }
      }
      instructions.push({
        index: index + 1,
        programId,
        programName: getProgramLabel(programId),
        ...(memoText ? { memoText } : {}),
      });
    });
  } else {
    const msgV0 = versioned.message;
    txFormat = "VersionedTransaction (v0)";
    feePayer = msgV0.staticAccountKeys[0]?.toBase58() ?? "";
    recentBlockhash = msgV0.recentBlockhash;
    addressLookupTableCount = msgV0.addressTableLookups.length;

    msgV0.compiledInstructions.forEach((ix, index) => {
      const programId =
        msgV0.staticAccountKeys[ix.programIdIndex]?.toBase58() ?? "Unknown";
      let memoText: string | undefined;
      if (programId === MEMO_PROGRAM_ADDRESS) {
        try {
          memoText = new TextDecoder().decode(ix.data);
        } catch {
          memoText = undefined;
        }
      }
      instructions.push({
        index: index + 1,
        programId,
        programName: getProgramLabel(programId),
        ...(memoText ? { memoText } : {}),
      });
    });
  }

  const programIds = new Set(instructions.map((ix) => ix.programId));
  const referencedAccountKeys = new Set<string>(programIds);
  if (versioned.version === "legacy") {
    const legacyTx = txToSend as Transaction;
    for (const ix of legacyTx.instructions) {
      for (const key of ix.keys) {
        referencedAccountKeys.add(key.pubkey.toBase58());
      }
    }
  } else {
    for (const key of versioned.message.staticAccountKeys) {
      referencedAccountKeys.add(key.toBase58());
    }
  }

  return {
    txToSend,
    byteLength: rawBytes.length,
    txFormat,
    feePayer,
    recentBlockhash,
    addressLookupTableCount,
    instructions,
    hasJupiterSwap: programIds.has("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"),
    hasMemo: programIds.has(MEMO_PROGRAM_ADDRESS),
    hasAtaCreate: programIds.has("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"),
    hasToken2022: referencedAccountKeys.has(
      "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
    ),
  };
}

function resolveActionHref(
  hrefTemplate: string,
  amountUsd: string,
  recipient: string
): string {
  const replaced = hrefTemplate
    .replace("{amount}", encodeURIComponent(amountUsd))
    .replace("{recipient}", encodeURIComponent(recipient));
  const url = new URL(replaced, "http://localhost");
  if (recipient) {
    url.searchParams.set("recipient", recipient);
  }
  return `${url.pathname}${url.search}`;
}

function extractPresetUsd(action: LinkedAction): string {
  try {
    const url = new URL(action.href, "http://localhost");
    const amt = url.searchParams.get("amountUsd");
    if (amt && !amt.includes("{")) return amt;
  } catch {
    // Fallback to label digits
  }
  const match = action.label.match(/\$(\d+(?:\.\d+)?)/);
  return match ? match[1] : "25";
}

function detectSealTone(description: string): {
  label: string;
  classes: string;
} | null {
  if (/Gift-Safe Seal/i.test(description)) {
    return {
      label: "Gift-Safe Seal",
      classes:
        "bg-[var(--seal-emerald-bg)] text-[var(--seal-emerald)] border-[var(--seal-emerald)]/30",
    };
  }
  if (/Heads-Up Seal/i.test(description)) {
    return {
      label: "Heads-Up Seal",
      classes:
        "bg-[var(--seal-amber-bg)] text-[var(--seal-amber-ink)] border-[var(--seal-amber-wax)]/45",
    };
  }
  if (/Hold Notice/i.test(description)) {
    return {
      label: "Hold Notice",
      classes:
        "bg-[var(--seal-crimson-bg)] text-[var(--seal-crimson-ink)] border-[var(--seal-crimson-wax)]/40",
    };
  }
  return null;
}

export function BlinkPreviewClient({
  initialSearchParams,
}: BlinkPreviewClientProps) {
  const { publicKey, connected, sendTransaction } = useWallet();
  const { setVisible: setWalletModalVisible } = useWalletModal();

  const origin = useSyncExternalStore(
    emptySubscribe,
    getClientOrigin,
    getServerOrigin
  );

  const initialMint = isValidSolanaAddress(initialSearchParams.mint)
    ? initialSearchParams.mint.trim()
    : DEFAULT_BLINK_MINT;
  const toName = (initialSearchParams.to ?? "").trim().slice(0, 60);
  const fromName = (initialSearchParams.from ?? "").trim().slice(0, 60);
  const note = (initialSearchParams.msg ?? "").trim().slice(0, 220);
  const rawOcc = (initialSearchParams.occ ?? "").trim() as EnvelopeOccasion;
  const occasion = VALID_OCCASIONS.has(rawOcc) ? rawOcc : undefined;
  const initialRecipient = isValidSolanaAddress(initialSearchParams.recipient)
    ? initialSearchParams.recipient.trim()
    : "";
  const initialAmount = (() => {
    const raw = Number(initialSearchParams.amountUsd);
    if (Number.isFinite(raw) && raw >= 1 && raw <= 10000) {
      return String(Math.round(raw * 100) / 100);
    }
    return "25";
  })();

  const [activeMint, setActiveMint] = useState<string>(initialMint);
  const [recipientInput, setRecipientInput] = useState<string>(initialRecipient);
  const [customAmountInput, setCustomAmountInput] =
    useState<string>(initialAmount);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);

  const [actionLoading, setActionLoading] = useState<boolean>(true);
  const [actionCheck, setActionCheck] = useState<LiveActionGetCheck | null>(
    null
  );
  const [actionsJsonCheck, setActionsJsonCheck] =
    useState<LiveActionsJsonCheck | null>(null);
  const [iconFailed, setIconFailed] = useState<boolean>(false);

  const [postLoading, setPostLoading] = useState<boolean>(false);
  const [activePostLabel, setActivePostLabel] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [walletPromptHint, setWalletPromptHint] = useState<string | null>(null);
  const [inspectedTx, setInspectedTx] =
    useState<InspectedTransactionResult | null>(null);

  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const actionApiRelativePath = useMemo(() => {
    const qs = new URLSearchParams();
    qs.set("mint", activeMint);
    if (toName) qs.set("to", toName);
    if (fromName) qs.set("from", fromName);
    if (note) qs.set("msg", note);
    if (initialRecipient) qs.set("recipient", initialRecipient);
    return `/api/actions/gift?${qs.toString()}`;
  }, [activeMint, fromName, initialRecipient, note, toName]);

  const blinkParams = useMemo(
    () => ({
      mint: activeMint,
      ...(toName ? { to: toName } : {}),
      ...(fromName ? { from: fromName } : {}),
      ...(note ? { msg: note } : {}),
      ...(occasion ? { occ: occasion } : {}),
      ...(isValidSolanaAddress(recipientInput)
        ? { recipient: recipientInput.trim() }
        : initialRecipient
          ? { recipient: initialRecipient }
          : {}),
    }),
    [activeMint, fromName, initialRecipient, note, occasion, recipientInput, toName]
  );

  const canonicalActionApiUrl = useMemo(
    () => buildActionApiUrl(origin, blinkParams),
    [blinkParams, origin]
  );
  const canonicalSolanaActionUri = useMemo(
    () => buildSolanaActionUri(origin, blinkParams),
    [blinkParams, origin]
  );
  const shareableBlinkUrl = useMemo(
    () => buildDialectBlinkUrl(origin, blinkParams),
    [blinkParams, origin]
  );

  const displayHost = useMemo(() => {
    try {
      return new URL(origin).host;
    } catch {
      return "sunwrap.vercel.app";
    }
  }, [origin]);

  // Perform REAL live GET /api/actions/gift?... and GET /actions.json checks
  useEffect(() => {
    const controller = new AbortController();
    const startMs = performance.now();

    Promise.all([
      fetch(actionApiRelativePath, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (res): Promise<LiveActionGetCheck> => {
          const latencyMs = Math.max(1, Math.round(performance.now() - startMs));
          const text = await res.text();
          let parsed: ActionGetResponse | null = null;
          let pretty = text;
          try {
            const obj = JSON.parse(text) as ActionGetResponse;
            parsed = obj;
            pretty = JSON.stringify(obj, null, 2);
          } catch {
            // Retain raw text if non-JSON
          }
          return {
            status: res.status,
            ok: res.ok,
            latencyMs,
            headers: {
              actionVersion: res.headers.get("x-action-version"),
              blockchainIds: res.headers.get("x-blockchain-ids"),
              corsOrigin: res.headers.get("access-control-allow-origin"),
              corsMethods: res.headers.get("access-control-allow-methods"),
              contentType: res.headers.get("content-type"),
            },
            payload: parsed,
            rawJson: pretty,
            errorMessage: res.ok
              ? null
              : `GET /api/actions/gift returned HTTP ${res.status}.`,
            fetchedAt: new Date().toLocaleTimeString(),
          };
        })
        .catch((err: unknown): LiveActionGetCheck | null => {
          if ((err as Error)?.name === "AbortError") return null;
          return {
            status: 0,
            ok: false,
            latencyMs: Math.max(1, Math.round(performance.now() - startMs)),
            headers: {
              actionVersion: null,
              blockchainIds: null,
              corsOrigin: null,
              corsMethods: null,
              contentType: null,
            },
            payload: null,
            rawJson: "",
            errorMessage:
              err instanceof Error
                ? err.message
                : "Could not reach /api/actions/gift.",
            fetchedAt: new Date().toLocaleTimeString(),
          };
        }),

      fetch("/actions.json", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (res): Promise<LiveActionsJsonCheck> => {
          const text = await res.text();
          let pretty = text;
          let ruleCount = 0;
          try {
            const obj = JSON.parse(text) as { rules?: unknown[] };
            pretty = JSON.stringify(obj, null, 2);
            ruleCount = Array.isArray(obj.rules) ? obj.rules.length : 0;
          } catch {
            // Keep raw text
          }
          return {
            status: res.status,
            ok: res.ok,
            rawJson: pretty,
            ruleCount,
          };
        })
        .catch((err: unknown): LiveActionsJsonCheck | null => {
          if ((err as Error)?.name === "AbortError") return null;
          return {
            status: 0,
            ok: false,
            rawJson: "",
            ruleCount: 0,
          };
        }),
    ])
      .then(([getResult, rulesResult]) => {
        if (controller.signal.aborted) return;
        if (getResult) setActionCheck(getResult);
        if (rulesResult) setActionsJsonCheck(rulesResult);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setActionLoading(false);
        }
      });

    return () => controller.abort();
  }, [actionApiRelativePath, refreshNonce]);

  const copyValue = useCallback(async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable; ignore cleanly.
    }
  }, []);

  const handleSelectPresetMint = (mint: string) => {
    if (mint === activeMint) return;
    setActiveMint(mint);
    setIconFailed(false);
    setActionLoading(true);
    setPostError(null);
    setWalletPromptHint(null);
    setInspectedTx(null);
  };

  const handleManualRefresh = () => {
    setActionLoading(true);
    setIconFailed(false);
    setRefreshNonce((prev) => prev + 1);
  };

  const handleFillSampleRecipient = () => {
    const sample = Keypair.generate().publicKey.toBase58();
    setRecipientInput(sample);
    setPostError(null);
  };

  const linkedActions = useMemo(
    () => actionCheck?.payload?.links?.actions ?? [],
    [actionCheck]
  );

  const presetActions = useMemo(
    () => linkedActions.filter((action) => !action.href.includes("{amount}")),
    [linkedActions]
  );

  const customAction = useMemo(
    () => linkedActions.find((action) => action.href.includes("{amount}")) ?? null,
    [linkedActions]
  );

  const executePostAction = useCallback(
    async ({
      hrefTemplate,
      amountUsd,
      mode,
      label,
    }: {
      hrefTemplate: string;
      amountUsd: string;
      mode: "wallet" | "simulated";
      label: string;
    }) => {
      setPostError(null);
      setWalletPromptHint(null);

      const parsedAmount = Number(amountUsd);
      if (!Number.isFinite(parsedAmount) || parsedAmount < 1 || parsedAmount > 10000) {
        setPostError("Gift amount must be between $1 and $10,000 USD.");
        return;
      }

      const trimmedRecipient = recipientInput.trim();
      let resolvedRecipient = trimmedRecipient;

      if (mode === "wallet") {
        if (!connected || !publicKey) {
          setCustomAmountInput(String(Math.round(parsedAmount * 100) / 100));
          setWalletPromptHint(
            `Connect a Solana wallet to sign & send $${parsedAmount}, or click "Simulate POST & Inspect Transaction" below to verify the live API without a wallet.`
          );
          setWalletModalVisible(true);
          return;
        }
        if (!isValidSolanaAddress(trimmedRecipient)) {
          setPostError(
            "Enter a valid recipient Solana wallet address above (or click 'Use my wallet' to test a self-gift)."
          );
          return;
        }
      } else {
        if (!trimmedRecipient) {
          resolvedRecipient = Keypair.generate().publicKey.toBase58();
        } else if (!isValidSolanaAddress(trimmedRecipient)) {
          setPostError(
            "The recipient address entered above is not a valid Solana base58 public key."
          );
          return;
        }
      }

      const senderPubkey =
        mode === "wallet" && publicKey
          ? publicKey.toBase58()
          : connected && publicKey
            ? publicKey.toBase58()
            : Keypair.generate().publicKey.toBase58();

      const resolvedPostUrl = resolveActionHref(
        hrefTemplate,
        String(Math.round(parsedAmount * 100) / 100),
        resolvedRecipient
      );

      setPostLoading(true);
      setActivePostLabel(label);
      const startMs = performance.now();

      try {
        const res = await fetch(resolvedPostUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ account: senderPubkey }),
        });

        const latencyMs = Math.max(1, Math.round(performance.now() - startMs));
        const actionVersion = res.headers.get("x-action-version");
        const json = (await res.json()) as {
          transaction?: string;
          message?: string;
        };

        if (!res.ok || !json.transaction) {
          throw new Error(
            json.message || `POST /api/actions/gift returned HTTP ${res.status}.`
          );
        }

        const decoded = inspectSerializedTransaction(json.transaction);

        const baseResult: InspectedTransactionResult = {
          mode,
          httpStatus: res.status,
          latencyMs,
          actionVersion,
          postUrl: resolvedPostUrl,
          senderPubkey,
          recipientPubkey: resolvedRecipient,
          amountUsd: String(Math.round(parsedAmount * 100) / 100),
          message:
            json.message || "Solana Action returned a valid mainnet transaction.",
          base64Transaction: json.transaction,
          byteLength: decoded.byteLength,
          txFormat: decoded.txFormat,
          feePayer: decoded.feePayer,
          recentBlockhash: decoded.recentBlockhash,
          addressLookupTableCount: decoded.addressLookupTableCount,
          instructions: decoded.instructions,
          hasJupiterSwap: decoded.hasJupiterSwap,
          hasMemo: decoded.hasMemo,
          hasAtaCreate: decoded.hasAtaCreate,
          hasToken2022: decoded.hasToken2022,
          ...(mode === "wallet" ? { confirmationState: "submitting" } : {}),
        };

        setInspectedTx(baseResult);

        if (mode === "wallet") {
          const connection = getSolanaConnection("confirmed");
          const signature = await sendTransaction(decoded.txToSend, connection);
          setInspectedTx({
            ...baseResult,
            submittedSignature: signature,
            confirmationState: "confirming",
          });
          await confirmSignatureByPolling(connection, signature);
          setInspectedTx({
            ...baseResult,
            submittedSignature: signature,
            confirmationState: "confirmed",
          });
        }
      } catch (err) {
        setPostError(
          formatFriendlySolanaError(
            err,
            "Could not complete the Solana Action POST request. Please try again."
          )
        );
      } finally {
        setPostLoading(false);
        setActivePostLabel(null);
      }
    },
    [connected, publicKey, recipientInput, sendTransaction, setWalletModalVisible]
  );

  const handleSimulatePost = () => {
    const template =
      customAction?.href ??
      `${actionApiRelativePath}&amountUsd={amount}&recipient={recipient}`;
    const safeAmount = (() => {
      const n = Number(customAmountInput);
      return Number.isFinite(n) && n >= 1 && n <= 10000
        ? String(Math.round(n * 100) / 100)
        : "25";
    })();
    void executePostAction({
      hrefTemplate: template,
      amountUsd: safeAmount,
      mode: "simulated",
      label: `Simulate $${safeAmount} POST`,
    });
  };

  const actionPayload = actionCheck?.payload ?? null;
  const sealBadge = actionPayload?.description
    ? detectSealTone(actionPayload.description)
    : null;

  const isCustomMint = !QUICK_BLINK_PRESETS.some((p) => p.mint === activeMint);

  return (
    <div className="max-w-[1160px] w-full mx-auto px-5 sm:px-8 py-8 sm:py-12 space-y-8">
      {/* Top Editorial Header */}
      <div className="space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors"
        >
          <ArrowLeft size={14} strokeWidth={1.6} />
          <span>Back to Sunwrap</span>
        </Link>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-[64ch]">
            <h1 className="font-serif text-[30px] sm:text-[38px] font-semibold leading-[1.12] tracking-[-0.02em] text-[var(--ink-primary)]">
              Live Solana Blink Card
            </h1>
            <p className="text-[15px] leading-[1.6] text-[var(--ink-secondary)]">
              Sunwrap&apos;s built-in interactive Solana Actions v2.2.1 client
              and live spec inspector, querying{" "}
              <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-[var(--bg-linen-tray)] text-[var(--ink-primary)]">
                /api/actions/gift
              </code>{" "}
              and{" "}
              <code className="font-mono text-[13px] px-1.5 py-0.5 rounded bg-[var(--bg-linen-tray)] text-[var(--ink-primary)]">
                /actions.json
              </code>{" "}
              in real time.
            </p>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={actionLoading}
            className="self-start md:self-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] disabled:opacity-60 px-4 py-2 text-[13px] font-semibold text-[var(--ink-primary)] cursor-pointer transition-colors whitespace-nowrap"
          >
            <RefreshCw
              size={14}
              strokeWidth={1.6}
              className={actionLoading ? "animate-spin" : ""}
            />
            <span>Re-verify live GET</span>
          </button>
        </div>

        {/* Quick Asset Switcher Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[12px] font-semibold text-[var(--ink-muted)] mr-1">
            Inspect token:
          </span>
          {QUICK_BLINK_PRESETS.map((preset) => {
            const active = activeMint === preset.mint;
            return (
              <button
                key={preset.mint}
                type="button"
                onClick={() => handleSelectPresetMint(preset.mint)}
                className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)] ${
                  active
                    ? "bg-[var(--ink-primary)] text-[var(--ink-on-accent)]"
                    : "bg-[var(--surface-parchment)] text-[var(--ink-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-input)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>{preset.symbol}</span>
                <span
                  className={`ml-1.5 font-normal text-[11.5px] ${
                    active ? "text-[var(--ink-on-accent)]/75" : "text-[var(--ink-muted)]"
                  }`}
                >
                  {preset.label}
                </span>
              </button>
            );
          })}
          {isCustomMint && (
            <span className="rounded-full bg-[var(--ink-primary)] text-[var(--ink-on-accent)] px-3.5 py-1.5 text-[12.5px] font-mono">
              Custom: {truncateAddress(activeMint, 4)}
            </span>
          )}
        </div>
      </div>

      {/* Main Two-Column Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-start">
        {/* LEFT COLUMN (7 cols): Interactive Solana Action / Blink Card */}
        <div className="lg:col-span-7 space-y-5">
          <section
            aria-label="Interactive Solana Blink Card"
            className="rounded-[16px] bg-[var(--surface-parchment)] border border-[var(--border-paper)] shadow-[var(--shadow-envelope)] overflow-hidden"
          >
            {/* Blink Verified Domain Top Strip */}
            <div className="bg-[var(--bg-linen-tray)]/80 border-b border-[var(--border-subtle)] px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                    actionLoading
                      ? "bg-[var(--seal-amber-wax)] animate-pulse"
                      : actionCheck?.ok
                        ? "bg-[var(--seal-emerald)]"
                        : "bg-[var(--seal-crimson-wax)]"
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono text-[12.5px] font-medium text-[var(--ink-primary)] truncate">
                  {displayHost}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-parchment)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)] whitespace-nowrap">
                  <ShieldCheck
                    size={12}
                    strokeWidth={1.7}
                    className="text-[var(--seal-emerald)]"
                  />
                  <span>
                    Action v{actionCheck?.headers.actionVersion ?? "2.2.1"}
                  </span>
                </span>
              </div>

              <div className="flex items-center gap-2 font-mono text-[11.5px] text-[var(--ink-muted)]">
                {actionLoading ? (
                  <span>Fetching live action...</span>
                ) : actionCheck ? (
                  <>
                    <span
                      className={
                        actionCheck.ok
                          ? "text-[var(--seal-emerald)] font-semibold"
                          : "text-[var(--seal-crimson-ink)] font-semibold"
                      }
                    >
                      HTTP {actionCheck.status || "ERR"}
                    </span>
                    <span>{actionCheck.latencyMs}ms</span>
                  </>
                ) : null}
              </div>
            </div>

            {/* Blink Body */}
            <div className="p-5 sm:p-6 space-y-5">
              {actionLoading && !actionPayload ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
                  <Loader2
                    size={26}
                    strokeWidth={1.6}
                    className="animate-spin text-[var(--wax-terracotta)]"
                  />
                  <p className="text-[14px] font-medium text-[var(--ink-secondary)]">
                    Loading live Solana Action metadata from CoinGecko &amp;
                    Sunwrap...
                  </p>
                </div>
              ) : actionCheck && !actionCheck.ok ? (
                <div className="rounded-[12px] border border-[var(--seal-crimson-wax)] bg-[var(--seal-crimson-bg)] p-4 flex items-start gap-3 text-[13.5px] text-[var(--seal-crimson-ink)]">
                  <AlertTriangle
                    size={18}
                    strokeWidth={1.6}
                    className="shrink-0 mt-0.5"
                  />
                  <div className="space-y-2">
                    <p className="font-semibold">
                      {actionCheck.errorMessage ||
                        "Could not load the Solana Action response."}
                    </p>
                    <button
                      type="button"
                      onClick={handleManualRefresh}
                      className="rounded-full bg-[var(--surface-parchment)] border border-[var(--seal-crimson-wax)]/40 px-3.5 py-1.5 text-[12px] font-semibold text-[var(--seal-crimson-ink)] cursor-pointer"
                    >
                      Retry live GET
                    </button>
                  </div>
                </div>
              ) : actionPayload ? (
                <>
                  {/* Action Icon + Title + Seal Badge */}
                  <div className="flex items-start gap-4">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-[14px] border border-[var(--border-paper)] bg-[var(--bg-linen)] p-2 shadow-[var(--shadow-paper-sm)] shrink-0 flex items-center justify-center overflow-hidden">
                      {actionPayload.icon && !iconFailed ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={actionPayload.icon}
                            alt={actionPayload.title}
                            width={72}
                            height={72}
                            onError={() => setIconFailed(true)}
                            className="w-full h-full rounded-[10px] object-cover"
                          />
                        </>
                      ) : (
                        <Sparkles
                          size={28}
                          strokeWidth={1.5}
                          className="text-[var(--wax-terracotta)]"
                        />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {sealBadge && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${sealBadge.classes}`}
                          >
                            <ShieldCheck size={12} strokeWidth={1.7} />
                            <span>{sealBadge.label}</span>
                          </span>
                        )}
                        <span className="rounded-full bg-[var(--bg-linen-tray)] border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                          {truncateAddress(activeMint, 4)}
                        </span>
                      </div>

                      <h2 className="font-serif text-[23px] sm:text-[26px] font-semibold leading-[1.2] tracking-[-0.015em] text-[var(--ink-primary)]">
                        {actionPayload.title}
                      </h2>
                    </div>
                  </div>

                  {/* Live Action Description */}
                  <p className="text-[14px] leading-[1.62] text-[var(--ink-secondary)] bg-[var(--bg-linen)]/70 rounded-[10px] border border-[var(--border-subtle)] px-4 py-3">
                    {actionPayload.description}
                  </p>

                  {/* Recipient Wallet Address Input */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="blink-recipient-wallet"
                        className="text-[13px] font-semibold text-[var(--ink-primary)]"
                      >
                        Recipient Solana wallet address
                      </label>
                      <div className="flex items-center gap-2">
                        {connected && publicKey && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecipientInput(publicKey.toBase58());
                              setPostError(null);
                            }}
                            className="text-[12px] font-semibold text-[var(--wax-terracotta)] hover:underline cursor-pointer"
                          >
                            Use my wallet
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleFillSampleRecipient}
                          className="text-[12px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] underline decoration-[var(--border-paper)] underline-offset-2 cursor-pointer"
                        >
                          Fill sample address
                        </button>
                      </div>
                    </div>
                    <input
                      id="blink-recipient-wallet"
                      type="text"
                      value={recipientInput}
                      onChange={(e) => {
                        setRecipientInput(e.target.value);
                        setPostError(null);
                      }}
                      placeholder="Paste a Solana mainnet pubkey (or leave blank for Simulate POST)"
                      className="w-full rounded-[10px] border border-[var(--border-input)] bg-[var(--surface-parchment)] px-3.5 py-2.5 font-mono text-[13px] text-[var(--ink-primary)] placeholder:font-sans placeholder:text-[var(--ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)]"
                    />
                  </div>

                  {/* Preset USD Action Buttons from ActionGetResponse */}
                  {presetActions.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[12px] font-semibold text-[var(--ink-muted)]">
                        Quick gift amounts (from live{" "}
                        <code className="font-mono">links.actions</code>)
                      </p>
                      <div className="grid grid-cols-3 gap-2.5">
                        {presetActions.map((action) => {
                          const usd = extractPresetUsd(action);
                          const isBusy =
                            postLoading && activePostLabel === action.label;
                          return (
                            <button
                              key={action.href}
                              type="button"
                              disabled={postLoading}
                              onClick={() =>
                                void executePostAction({
                                  hrefTemplate: action.href,
                                  amountUsd: usd,
                                  mode: "wallet",
                                  label: action.label,
                                })
                              }
                              className="inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-input)] bg-[var(--bg-linen)] hover:bg-[var(--bg-linen-tray)] hover:border-[var(--ink-primary)] disabled:opacity-60 px-3 py-3 text-[13.5px] font-semibold text-[var(--ink-primary)] transition-all active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
                            >
                              {isBusy ? (
                                <Loader2
                                  size={14}
                                  strokeWidth={1.7}
                                  className="animate-spin text-[var(--wax-terracotta)]"
                                />
                              ) : null}
                              <span>{action.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Custom USD Amount Action Row */}
                  <div className="space-y-2">
                    <label
                      htmlFor="blink-custom-usd"
                      className="block text-[12px] font-semibold text-[var(--ink-muted)]"
                    >
                      Custom gift amount in USD ($1 to $10,000)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative sm:w-40 shrink-0">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-[14px] font-semibold text-[var(--ink-muted)]">
                          $
                        </span>
                        <input
                          id="blink-custom-usd"
                          type="number"
                          min={1}
                          max={10000}
                          step="any"
                          value={customAmountInput}
                          onChange={(e) => {
                            setCustomAmountInput(e.target.value);
                            setPostError(null);
                          }}
                          className="w-full rounded-[10px] border border-[var(--border-input)] bg-[var(--surface-parchment)] pl-7 pr-3 py-2.5 font-mono text-[14px] font-semibold text-[var(--ink-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--wax-terracotta)]"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={postLoading}
                        onClick={() =>
                          void executePostAction({
                            hrefTemplate:
                              customAction?.href ??
                              `${actionApiRelativePath}&amountUsd={amount}&recipient={recipient}`,
                            amountUsd: customAmountInput,
                            mode: "wallet",
                            label:
                              customAction?.label ??
                              actionPayload.label ??
                              "Send Custom Gift",
                          })
                        }
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[var(--wax-terracotta)] hover:bg-[var(--wax-terracotta-hover)] disabled:opacity-60 text-[var(--ink-on-accent)] px-5 py-2.5 min-h-[44px] text-[14px] font-semibold transition-all active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wax-terracotta)]"
                      >
                        {postLoading &&
                        activePostLabel ===
                          (customAction?.label ??
                            actionPayload.label ??
                            "Send Custom Gift") ? (
                          <>
                            <Loader2
                              size={15}
                              strokeWidth={1.7}
                              className="animate-spin"
                            />
                            <span>Building transaction...</span>
                          </>
                        ) : connected ? (
                          <>
                            <Send size={15} strokeWidth={1.6} />
                            <span>
                              {customAction?.label ??
                                actionPayload.label ??
                                "Send Custom Gift"}
                            </span>
                          </>
                        ) : (
                          <>
                            <Wallet size={15} strokeWidth={1.6} />
                            <span>
                              Connect wallet to{" "}
                              {customAction?.label ??
                                actionPayload.label ??
                                "Gift"}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Safe Zero-Wallet Simulation Bar */}
                  <div className="rounded-[12px] border border-dashed border-[var(--border-input)]/70 bg-[var(--bg-linen)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-[13px] font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                        <FlaskConical
                          size={14}
                          strokeWidth={1.6}
                          className="text-[var(--wax-terracotta)]"
                        />
                        <span>Zero-wallet live POST verification</span>
                      </p>
                      <p className="text-[12px] leading-[1.5] text-[var(--ink-secondary)]">
                        Fires a real{" "}
                        <code className="font-mono text-[11.5px]">
                          POST /api/actions/gift
                        </code>{" "}
                        with a sample pubkey and decodes the live mainnet
                        transaction without moving funds.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={postLoading}
                      onClick={handleSimulatePost}
                      className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--ink-primary)] bg-[var(--surface-parchment)] hover:bg-[var(--ink-primary)] hover:text-[var(--ink-on-accent)] disabled:opacity-60 px-4 py-2.5 text-[12.5px] font-semibold text-[var(--ink-primary)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {postLoading &&
                      activePostLabel?.startsWith("Simulate") ? (
                        <>
                          <Loader2
                            size={14}
                            strokeWidth={1.7}
                            className="animate-spin"
                          />
                          <span>Building live tx...</span>
                        </>
                      ) : (
                        <>
                          <FlaskConical size={14} strokeWidth={1.6} />
                          <span>Simulate POST &amp; Inspect Transaction</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Wallet Prompt Info Notice */}
                  {walletPromptHint && (
                    <div className="rounded-[10px] border border-[var(--seal-amber-wax)] bg-[var(--seal-amber-bg)] px-3.5 py-2.5 text-[12.5px] leading-[1.5] text-[var(--seal-amber-ink)]">
                      {walletPromptHint}
                    </div>
                  )}

                  {/* Inline POST Error */}
                  {postError && (
                    <div className="rounded-[10px] border border-[var(--seal-crimson-wax)] bg-[var(--seal-crimson-bg)] px-3.5 py-2.5 text-[13px] text-[var(--seal-crimson-ink)] flex items-start gap-2">
                      <AlertTriangle
                        size={16}
                        strokeWidth={1.6}
                        className="shrink-0 mt-0.5"
                      />
                      <span>{postError}</span>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </section>

          {/* Live POST Decoded Transaction Inspector */}
          {inspectedTx && (
            <section
              aria-label="Live POST Transaction Inspection"
              className="rounded-[14px] border border-[var(--seal-emerald)]/40 bg-[var(--surface-parchment)] shadow-[var(--shadow-paper-sm)] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[var(--seal-emerald)]">
                  <CheckCircle2 size={18} strokeWidth={1.7} />
                  <h3 className="text-[14.5px] font-semibold">
                    {inspectedTx.mode === "simulated"
                      ? "Live POST /api/actions/gift verified (unsigned)"
                      : inspectedTx.confirmationState === "confirmed"
                        ? "Gift transaction confirmed on Solana!"
                        : inspectedTx.confirmationState === "confirming"
                          ? "Confirming transaction on Solana..."
                          : "Awaiting wallet signature..."}
                  </h3>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11.5px] text-[var(--ink-muted)]">
                  <span className="text-[var(--seal-emerald)] font-semibold">
                    HTTP {inspectedTx.httpStatus}
                  </span>
                  <span>{inspectedTx.latencyMs}ms</span>
                  <span>{inspectedTx.byteLength} bytes</span>
                </div>
              </div>

              <p className="text-[13.5px] leading-[1.55] text-[var(--ink-primary)] bg-[var(--seal-emerald-bg)]/60 border border-[var(--seal-emerald)]/20 rounded-[10px] px-3.5 py-2.5">
                {inspectedTx.message}
              </p>

              {/* Feature Badges */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--bg-linen-tray)] border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11.5px] text-[var(--ink-primary)]">
                  {inspectedTx.txFormat}
                </span>
                {inspectedTx.hasJupiterSwap && (
                  <span className="rounded-full bg-[var(--seal-emerald-bg)] border border-[var(--seal-emerald)]/30 px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--seal-emerald)]">
                    Jupiter Swap v1 Route
                  </span>
                )}
                {inspectedTx.hasToken2022 && (
                  <span className="rounded-full bg-[var(--seal-gold-bg)] border border-[var(--seal-gold-rim)]/30 px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--seal-gold-ink)]">
                    Token-2022
                  </span>
                )}
                {inspectedTx.hasAtaCreate && (
                  <span className="rounded-full bg-[var(--bg-linen)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                    Idempotent Recipient ATA
                  </span>
                )}
                {inspectedTx.hasMemo && (
                  <span className="rounded-full bg-[var(--bg-linen)] border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--ink-secondary)]">
                    SPL Memo Included
                  </span>
                )}
                {inspectedTx.addressLookupTableCount > 0 && (
                  <span className="rounded-full bg-[var(--bg-linen)] border border-[var(--border-subtle)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                    {inspectedTx.addressLookupTableCount} ALT
                    {inspectedTx.addressLookupTableCount === 1 ? "" : "s"}
                  </span>
                )}
              </div>

              {/* Metadata Grid */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px] bg-[var(--bg-linen)] rounded-[10px] border border-[var(--border-subtle)] p-3.5">
                <div>
                  <dt className="text-[var(--ink-muted)] font-medium">
                    Sender account (fee payer)
                  </dt>
                  <dd className="font-mono text-[var(--ink-primary)] mt-0.5">
                    {truncateAddress(
                      inspectedTx.feePayer || inspectedTx.senderPubkey,
                      6
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)] font-medium">
                    Recipient wallet
                  </dt>
                  <dd className="font-mono text-[var(--ink-primary)] mt-0.5">
                    {truncateAddress(inspectedTx.recipientPubkey, 6)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)] font-medium">
                    Recent mainnet blockhash
                  </dt>
                  <dd className="font-mono text-[var(--ink-primary)] mt-0.5">
                    {truncateAddress(inspectedTx.recentBlockhash, 8)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)] font-medium">
                    Action header &amp; amount
                  </dt>
                  <dd className="font-mono text-[var(--ink-primary)] mt-0.5">
                    v{inspectedTx.actionVersion ?? "2.2.1"} / $
                    {inspectedTx.amountUsd} USD
                  </dd>
                </div>
              </dl>

              {/* Decoded Instructions List */}
              <div className="space-y-2">
                <p className="text-[12px] font-semibold text-[var(--ink-secondary)]">
                  Decoded instructions ({inspectedTx.instructions.length})
                </p>
                <ol className="space-y-1.5">
                  {inspectedTx.instructions.map((ix) => (
                    <li
                      key={`${ix.index}-${ix.programId}`}
                      className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-linen)]/60 px-3 py-2 text-[12px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {ix.index}. {ix.programName}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                          {truncateAddress(ix.programId, 6)}
                        </span>
                      </div>
                      {ix.memoText && (
                        <p className="mt-1 font-mono text-[11.5px] text-[var(--ink-secondary)] break-words">
                          Memo: &ldquo;{ix.memoText}&rdquo;
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </div>

              {/* Copyable Base64 Transaction Payload */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-semibold text-[var(--ink-secondary)]">
                    Serialized base64 transaction
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue("txBase64", inspectedTx.base64Transaction)
                    }
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--wax-terracotta)] hover:underline cursor-pointer"
                  >
                    {copiedKey === "txBase64" ? (
                      <>
                        <Check size={13} strokeWidth={1.7} />
                        <span>Copied base64</span>
                      </>
                    ) : (
                      <>
                        <Copy size={13} strokeWidth={1.5} />
                        <span>Copy base64</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-linen)] p-2.5 font-mono text-[11px] text-[var(--ink-secondary)] overflow-x-auto whitespace-nowrap">
                  {inspectedTx.base64Transaction.slice(0, 140)}
                  {inspectedTx.base64Transaction.length > 140 ? "..." : ""}
                </pre>
              </div>

              {/* Solscan link if broadcast */}
              {inspectedTx.submittedSignature && (
                <div className="pt-1">
                  <a
                    href={`https://solscan.io/tx/${inspectedTx.submittedSignature}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] text-[var(--ink-on-accent)] px-4 py-2 text-[12.5px] font-semibold hover:opacity-90 transition-opacity"
                  >
                    <span>View transaction on Solscan</span>
                    <ExternalLink size={13} strokeWidth={1.5} />
                  </a>
                </div>
              )}
            </section>
          )}
        </div>

        {/* RIGHT COLUMN (5 cols): Canonical URIs + Collapsible Spec Inspector */}
        <div className="lg:col-span-5 space-y-5">
          {/* Canonical solana-action: URI & Direct Links Card */}
          <section
            aria-label="Solana Action URI and Wallet Compatibility"
            className="rounded-[14px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] shadow-[var(--shadow-paper-sm)] p-5 space-y-4"
          >
            <div className="space-y-1">
              <h2 className="font-serif text-[21px] font-semibold leading-[1.2] text-[var(--ink-primary)]">
                Canonical Blink &amp; Action URIs
              </h2>
              <p className="text-[13px] leading-[1.55] text-[var(--ink-secondary)]">
                Compatible with Phantom, Backpack, Solflare, and any Solana
                Actions v2.2.1 client.
              </p>
            </div>

            {/* Canonical solana-action: URI */}
            <div className="space-y-1.5">
              <label
                htmlFor="canonical-solana-action-uri"
                className="block text-[12px] font-semibold text-[var(--ink-secondary)]"
              >
                Canonical <code className="font-mono">solana-action:</code> URI
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="canonical-solana-action-uri"
                  type="text"
                  readOnly
                  value={canonicalSolanaActionUri}
                  className="flex-1 min-w-0 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-linen)] px-3 py-2 font-mono text-[11.5px] text-[var(--ink-primary)]"
                />
                <button
                  type="button"
                  onClick={() =>
                    void copyValue("actionUri", canonicalSolanaActionUri)
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] px-3.5 py-2 text-[12px] font-semibold text-[var(--ink-primary)] whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === "actionUri" ? (
                    <>
                      <Check
                        size={13}
                        strokeWidth={1.7}
                        className="text-[var(--seal-emerald)]"
                      />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} strokeWidth={1.5} />
                      <span>Copy URI</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Shareable Interactive /blink Page Link */}
            <div className="space-y-1.5">
              <label
                htmlFor="shareable-blink-page-url"
                className="block text-[12px] font-semibold text-[var(--ink-secondary)]"
              >
                Shareable Blink Card link
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="shareable-blink-page-url"
                  type="text"
                  readOnly
                  value={shareableBlinkUrl}
                  className="flex-1 min-w-0 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-linen)] px-3 py-2 font-mono text-[11.5px] text-[var(--ink-primary)]"
                />
                <button
                  type="button"
                  onClick={() => void copyValue("blinkPage", shareableBlinkUrl)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-input)] bg-[var(--surface-parchment)] hover:bg-[var(--bg-linen-tray)] px-3.5 py-2 text-[12px] font-semibold text-[var(--ink-primary)] whitespace-nowrap cursor-pointer"
                >
                  {copiedKey === "blinkPage" ? (
                    <>
                      <Check
                        size={13}
                        strokeWidth={1.7}
                        className="text-[var(--seal-emerald)]"
                      />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 size={13} strokeWidth={1.5} />
                      <span>Copy link</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Direct Raw Endpoint Links */}
            <div className="pt-1 flex flex-wrap items-center gap-2">
              <a
                href={canonicalActionApiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-linen)] hover:border-[var(--border-input)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink-primary)] transition-colors"
              >
                <span>Open GET /api/actions/gift</span>
                <ExternalLink size={12} strokeWidth={1.6} />
              </a>
              <a
                href="/actions.json"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-linen)] hover:border-[var(--border-input)] px-3.5 py-1.5 text-[12px] font-semibold text-[var(--ink-primary)] transition-colors"
              >
                <span>Open /actions.json</span>
                <ExternalLink size={12} strokeWidth={1.6} />
              </a>
            </div>

            {/* Wallet Chips */}
            <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--ink-muted)]">
              <span className="font-semibold text-[var(--ink-secondary)] mr-1">
                Ready for:
              </span>
              {["Phantom", "Backpack", "Solflare", "Solana Actions v2.2.1"].map(
                (name) => (
                  <span
                    key={name}
                    className="rounded-full bg-[var(--bg-linen-tray)]/80 px-2.5 py-0.5 font-medium text-[var(--ink-secondary)]"
                  >
                    {name}
                  </span>
                )
              )}
            </div>
          </section>

          {/* Collapsible Solana Actions Spec Inspector */}
          <section
            aria-label="Solana Actions Spec Inspector"
            className="rounded-[14px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] shadow-[var(--shadow-paper-sm)] overflow-hidden"
          >
            <button
              type="button"
              aria-expanded={inspectorOpen}
              onClick={() => setInspectorOpen((prev) => !prev)}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-linen)]/70 transition-colors cursor-pointer"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2">
                  <Code2
                    size={16}
                    strokeWidth={1.6}
                    className="text-[var(--wax-terracotta)] shrink-0"
                  />
                  <span className="font-serif text-[19px] font-semibold text-[var(--ink-primary)]">
                    Solana Actions Spec Inspector
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                  <span
                    className={`rounded-full px-2 py-0.5 border ${
                      actionCheck?.ok
                        ? "bg-[var(--seal-emerald-bg)] text-[var(--seal-emerald)] border-[var(--seal-emerald)]/30"
                        : "bg-[var(--bg-linen-tray)] text-[var(--ink-muted)] border-[var(--border-subtle)]"
                    }`}
                  >
                    GET /api/actions/gift {actionCheck?.status ?? "..."}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 border ${
                      actionsJsonCheck?.ok
                        ? "bg-[var(--seal-emerald-bg)] text-[var(--seal-emerald)] border-[var(--seal-emerald)]/30"
                        : "bg-[var(--bg-linen-tray)] text-[var(--ink-muted)] border-[var(--border-subtle)]"
                    }`}
                  >
                    /actions.json {actionsJsonCheck?.status ?? "..."}
                  </span>
                  {actionCheck?.headers.actionVersion && (
                    <span className="rounded-full bg-[var(--bg-linen)] text-[var(--ink-secondary)] border border-[var(--border-subtle)] px-2 py-0.5">
                      v{actionCheck.headers.actionVersion}
                    </span>
                  )}
                </div>
              </div>

              <ChevronDown
                size={18}
                strokeWidth={1.6}
                className={`text-[var(--ink-secondary)] shrink-0 transition-transform duration-150 ${
                  inspectorOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {inspectorOpen && (
              <div className="border-t border-[var(--border-subtle)] px-5 py-4 space-y-4 bg-[var(--bg-linen)]/45">
                {/* Verified Live Headers */}
                <div className="space-y-2">
                  <p className="text-[12px] font-semibold text-[var(--ink-primary)]">
                    Verified live response headers
                  </p>
                  <dl className="space-y-1.5 font-mono text-[11.5px]">
                    <div className="flex items-center justify-between gap-2 rounded-[8px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] px-3 py-2">
                      <dt className="text-[var(--ink-muted)]">
                        X-Action-Version
                      </dt>
                      <dd className="text-[var(--seal-emerald)] font-semibold">
                        {actionCheck?.headers.actionVersion ?? "not set"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-[8px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] px-3 py-2">
                      <dt className="text-[var(--ink-muted)] shrink-0">
                        X-Blockchain-Ids
                      </dt>
                      <dd className="text-[var(--ink-primary)] truncate">
                        {actionCheck?.headers.blockchainIds ?? "not set"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-[8px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] px-3 py-2">
                      <dt className="text-[var(--ink-muted)]">
                        Access-Control-Allow-Origin
                      </dt>
                      <dd className="text-[var(--seal-emerald)] font-semibold">
                        {actionCheck?.headers.corsOrigin ?? "not set"}
                      </dd>
                    </div>
                    {actionCheck?.headers.corsMethods && (
                      <div className="flex items-center justify-between gap-2 rounded-[8px] bg-[var(--surface-parchment)] border border-[var(--border-subtle)] px-3 py-2">
                        <dt className="text-[var(--ink-muted)] shrink-0">
                          Access-Control-Allow-Methods
                        </dt>
                        <dd className="text-[var(--ink-primary)] truncate">
                          {actionCheck.headers.corsMethods}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>

                {/* Raw /actions.json */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold text-[var(--ink-primary)]">
                      Raw <code className="font-mono">/actions.json</code> (
                      {actionsJsonCheck?.ruleCount ?? 0} rules)
                    </p>
                    {actionsJsonCheck?.rawJson && (
                      <button
                        type="button"
                        onClick={() =>
                          void copyValue("actionsJson", actionsJsonCheck.rawJson)
                        }
                        className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--wax-terracotta)] hover:underline cursor-pointer"
                      >
                        {copiedKey === "actionsJson" ? (
                          <>
                            <Check size={12} strokeWidth={1.7} />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} strokeWidth={1.5} />
                            <span>Copy JSON</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <pre className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)] p-3 font-mono text-[11px] leading-[1.5] text-[var(--ink-secondary)] overflow-x-auto max-h-56">
                    {actionsJsonCheck?.rawJson || "Loading /actions.json..."}
                  </pre>
                </div>

                {/* Raw GET /api/actions/gift JSON */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold text-[var(--ink-primary)]">
                      Raw <code className="font-mono">GET /api/actions/gift</code>
                    </p>
                    {actionCheck?.rawJson && (
                      <button
                        type="button"
                        onClick={() =>
                          void copyValue("actionGetJson", actionCheck.rawJson)
                        }
                        className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--wax-terracotta)] hover:underline cursor-pointer"
                      >
                        {copiedKey === "actionGetJson" ? (
                          <>
                            <Check size={12} strokeWidth={1.7} />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} strokeWidth={1.5} />
                            <span>Copy JSON</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <pre className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--surface-parchment)] p-3 font-mono text-[11px] leading-[1.5] text-[var(--ink-secondary)] overflow-x-auto max-h-80">
                    {actionCheck?.rawJson || "Loading /api/actions/gift..."}
                  </pre>
                </div>
              </div>
            )}
          </section>

          {/* Studio CTA Link */}
          <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-linen-tray)]/75 p-4 flex items-center justify-between gap-3">
            <p className="text-[13px] leading-[1.5] text-[var(--ink-secondary)]">
              Want to personalize a Blink with your own note, recipient, or any
              of Solana&apos;s 51M+ tokens?
            </p>
            <Link
              href="/#wrap"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink-primary)] text-[var(--ink-on-accent)] px-4 py-2 text-[12.5px] font-semibold whitespace-nowrap hover:opacity-90 transition-opacity"
            >
              <span>Open Studio</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
