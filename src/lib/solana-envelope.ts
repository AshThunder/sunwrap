import { Keypair, PublicKey } from "@solana/web3.js";
import bs58 from "bs58";
import { CURATED_GIFTS_BY_MINT, SOL_MINT } from "./curated-gifts";
import {
  FIAT_CURRENCIES,
  type EnvelopeOccasion,
  type FiatCurrency,
  type GiftEnvelopeData,
  type GiftEnvelopeMode,
} from "./types";

const DEFAULT_FALLBACK_MINT = "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re"; // GLDx
const DEFAULT_APP_ORIGIN = "http://localhost:3000";

const VALID_OCCASIONS: ReadonlySet<EnvelopeOccasion> = new Set([
  "holiday",
  "birthday",
  "thank-you",
  "lucky",
  "milestone",
]);

const VALID_FIAT_CODES: ReadonlySet<FiatCurrency> = new Set(
  FIAT_CURRENCIES.map((c) => c.code)
);

const VALID_MODES: ReadonlySet<GiftEnvelopeMode> = new Set([
  "magic-claim",
  "preview",
  "solana-pay",
]);

export interface EphemeralEnvelopeKeys {
  /** Public Solana address (base58) that holds the gift until unwrapped. */
  pubkey: string;
  /** 64-byte Ed25519 secret key encoded as base58. Keep strictly client-side in `#claim=`. */
  secretBase58: string;
}

export interface ParsedEnvelopeResult {
  data: GiftEnvelopeData;
  /** Non-custodial claim secret extracted strictly from URL hash `#claim=...`. Never log this value. */
  claimSecretBase58: string | null;
  /** Public address of the ephemeral gift envelope, if present or derivable from claim secret. */
  envelopePubkey: string | null;
  /** True when a valid Ed25519 claim secret was extracted from `#claim=` and matches `pk` (if provided). */
  hasValidSecret: boolean;
}

export interface SolanaPayUriParams {
  recipient: string;
  amount?: number | string;
  splTokenMint?: string;
  label?: string;
  message?: string;
  memo?: string;
  reference?: string;
}

export interface DialectBlinkParams {
  mint: string;
  to?: string;
  from?: string;
  msg?: string;
  occ?: EnvelopeOccasion;
  amountUsd?: number;
  recipient?: string;
}

/**
 * Safely validates whether a string is a valid base58 Solana public key.
 */
export function isValidSolanaAddress(value: string | null | undefined): boolean {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim();
  if (trimmed.length < 32 || trimmed.length > 44) return false;
  try {
    const pk = new PublicKey(trimmed);
    return pk.toBase58() === trimmed;
  } catch {
    return false;
  }
}

/**
 * Safely validates a base58-encoded 64-byte Solana Keypair secret without logging it.
 */
export function isValidSecretBase58(secret: string | null | undefined): boolean {
  return derivePubkeyFromSecret(secret) !== null;
}

/**
 * Reconstructs the public key from a base58-encoded ephemeral secret key.
 * Returns null on invalid input and never logs secret material.
 */
export function derivePubkeyFromSecret(
  secretBase58: string | null | undefined
): string | null {
  if (!secretBase58 || typeof secretBase58 !== "string") return null;
  const trimmed = secretBase58.trim();
  if (trimmed.length < 64 || trimmed.length > 128) return null;
  try {
    const bytes = bs58.decode(trimmed);
    if (bytes.length !== 64) return null;
    const keypair = Keypair.fromSecretKey(bytes);
    return keypair.publicKey.toBase58();
  } catch {
    return null;
  }
}

/**
 * Truncates a Solana base58 address for display (e.g. `7xK9...m3Q2`).
 */
export function truncateAddress(address: string, chars = 4): string {
  if (!address) return "";
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

/**
 * Generates a fresh non-custodial ephemeral Solana Keypair client-side.
 * The secret stays strictly in the shareable URL hash fragment (`#claim=...`).
 */
export function createEphemeralEnvelope(): EphemeralEnvelopeKeys {
  const keypair = Keypair.generate();
  return {
    pubkey: keypair.publicKey.toBase58(),
    secretBase58: bs58.encode(keypair.secretKey),
  };
}

function normalizeOrigin(origin: string | undefined | null): string {
  const candidate = (
    origin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    DEFAULT_APP_ORIGIN
  ).trim();
  return candidate.replace(/\/+$/, "");
}

function sanitizeText(value: string | null | undefined, maxLength: number): string {
  if (!value) return "";
  return value.trim().slice(0, maxLength);
}

/**
 * Encodes a Sunwrap Gift Envelope into a compact shareable `/gift` URL.
 *
 * Security invariant: `secretBase58` is placed STRICTLY in the URL hash fragment
 * (`#claim=<secretBase58>`), which browsers never transmit in HTTP requests to servers.
 */
export function buildEnvelopeUrl(
  origin: string,
  data: GiftEnvelopeData,
  secretBase58?: string
): string {
  const baseOrigin = normalizeOrigin(origin);
  const params = new URLSearchParams();

  if (data.toName) params.set("to", sanitizeText(data.toName, 80));
  if (data.fromName) params.set("from", sanitizeText(data.fromName, 80));
  if (data.message) params.set("msg", sanitizeText(data.message, 400));
  params.set("occ", data.occasion);
  params.set("mint", data.mint);
  if (data.symbol) params.set("sym", sanitizeText(data.symbol, 24));
  params.set("dec", String(Math.max(0, Math.min(18, Math.trunc(data.decimals)))));
  params.set("fiat", data.fiatCurrency);
  params.set("amt", String(data.fiatAmount));
  if (data.tokenAmount) params.set("tamt", sanitizeText(data.tokenAmount, 40));
  params.set("mode", data.mode);

  const derivedPubkey = secretBase58
    ? derivePubkeyFromSecret(secretBase58)
    : null;
  const resolvedPubkey =
    data.envelopePubkey && isValidSolanaAddress(data.envelopePubkey)
      ? data.envelopePubkey
      : derivedPubkey;

  if (resolvedPubkey) params.set("pk", resolvedPubkey);
  if (data.txSignature) params.set("tx", sanitizeText(data.txSignature, 120));
  if (data.id) params.set("id", sanitizeText(data.id, 48));
  if (data.createdAt) params.set("at", sanitizeText(data.createdAt, 40));

  const query = params.toString();
  const baseUrl = `${baseOrigin}/gift?${query}`;

  if (secretBase58 && derivedPubkey) {
    return `${baseUrl}#claim=${encodeURIComponent(secretBase58.trim())}`;
  }

  return baseUrl;
}

type SearchParamsInput =
  | URLSearchParams
  | Record<string, string | string[] | undefined>
  | string;

function toUrlSearchParams(input: SearchParamsInput): URLSearchParams {
  if (input instanceof URLSearchParams) return input;
  if (typeof input === "string") {
    const cleaned = input.startsWith("?") ? input.slice(1) : input;
    return new URLSearchParams(cleaned);
  }
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(input)) {
    if (Array.isArray(raw)) {
      if (raw[0] !== undefined) params.set(key, raw[0]);
    } else if (typeof raw === "string") {
      params.set(key, raw);
    }
  }
  return params;
}

function extractClaimSecretFromHash(hash?: string | null): string | null {
  if (!hash || typeof hash !== "string") return null;
  const trimmed = hash.trim().replace(/^#/, "");
  if (!trimmed) return null;

  // Support `#claim=<base58>` or `#foo=bar&claim=<base58>`
  const hashParams = new URLSearchParams(trimmed);
  const rawClaim = hashParams.get("claim");
  if (!rawClaim) return null;

  const candidate = rawClaim.trim();
  if (!isValidSecretBase58(candidate)) return null;
  return candidate;
}

/**
 * Safely parses and validates a Sunwrap `/gift` URL's query parameters and client hash fragment.
 * Never logs any claim secret material.
 */
export function parseEnvelopeFromUrl(
  searchParams: SearchParamsInput,
  hash?: string | null
): ParsedEnvelopeResult {
  const params = toUrlSearchParams(searchParams);

  const rawMint = params.get("mint")?.trim() ?? "";
  const mint = isValidSolanaAddress(rawMint) ? rawMint : DEFAULT_FALLBACK_MINT;
  const curated = CURATED_GIFTS_BY_MINT.get(mint);

  const rawOcc = params.get("occ")?.trim() as EnvelopeOccasion | undefined;
  const occasion: EnvelopeOccasion =
    rawOcc && VALID_OCCASIONS.has(rawOcc)
      ? rawOcc
      : (curated?.suggestedOccasion ?? "holiday");

  const rawFiat = params.get("fiat")?.trim().toLowerCase() as
    | FiatCurrency
    | undefined;
  const fiatCurrency: FiatCurrency =
    rawFiat && VALID_FIAT_CODES.has(rawFiat) ? rawFiat : "usd";

  const parsedAmt = Number(params.get("amt"));
  const fiatAmount =
    Number.isFinite(parsedAmt) && parsedAmt > 0 && parsedAmt <= 1_000_000
      ? parsedAmt
      : 25;

  const rawDec = params.get("dec");
  const parsedDec = rawDec !== null ? Number(rawDec) : Number.NaN;
  const decimals =
    Number.isInteger(parsedDec) && parsedDec >= 0 && parsedDec <= 18
      ? parsedDec
      : (curated?.decimals ?? (mint === SOL_MINT ? 9 : 6));

  const symbol =
    sanitizeText(params.get("sym"), 24) ||
    curated?.symbol ||
    (mint === SOL_MINT ? "SOL" : "TOKEN");

  const toName = sanitizeText(params.get("to"), 80) || "Friend";
  const fromName = sanitizeText(params.get("from"), 80) || "A Sunwrap Giver";
  const message =
    sanitizeText(params.get("msg"), 400) ||
    "Wrapped with care on Solana using Sunwrap.";

  const tokenAmount = sanitizeText(params.get("tamt"), 40) || undefined;
  const txSignature = sanitizeText(params.get("tx"), 120) || undefined;

  const rawPk = params.get("pk")?.trim() ?? "";
  const queryPubkey = isValidSolanaAddress(rawPk) ? rawPk : null;

  const claimSecretBase58 = extractClaimSecretFromHash(hash);
  const derivedPubkey = claimSecretBase58
    ? derivePubkeyFromSecret(claimSecretBase58)
    : null;

  const secretMatchesQueryPk =
    Boolean(derivedPubkey) && (!queryPubkey || derivedPubkey === queryPubkey);
  const validSecret = secretMatchesQueryPk ? claimSecretBase58 : null;
  const envelopePubkey = derivedPubkey && secretMatchesQueryPk
    ? derivedPubkey
    : queryPubkey;

  const rawMode = params.get("mode")?.trim() as GiftEnvelopeMode | undefined;
  let mode: GiftEnvelopeMode;
  if (rawMode && VALID_MODES.has(rawMode)) {
    mode = rawMode;
  } else if (validSecret || envelopePubkey) {
    mode = "magic-claim";
  } else {
    mode = "preview";
  }

  const id =
    sanitizeText(params.get("id"), 48) ||
    (envelopePubkey ? `env-${envelopePubkey.slice(0, 8)}` : `gift-${mint.slice(0, 8)}`);

  const rawAt = sanitizeText(params.get("at"), 40);
  const createdAt =
    rawAt && !Number.isNaN(Date.parse(rawAt)) ? rawAt : new Date().toISOString();

  const data: GiftEnvelopeData = {
    id,
    occasion,
    toName,
    fromName,
    message,
    mint,
    symbol,
    decimals,
    ...(tokenAmount ? { tokenAmount } : {}),
    fiatCurrency,
    fiatAmount,
    mode,
    ...(envelopePubkey ? { envelopePubkey } : {}),
    ...(txSignature ? { txSignature } : {}),
    createdAt,
  };

  return {
    data,
    claimSecretBase58: validSecret,
    envelopePubkey,
    hasValidSecret: Boolean(validSecret),
  };
}

function formatSolanaPayAmount(amount: number | string): string | null {
  if (typeof amount === "string") {
    const trimmed = amount.trim();
    if (!trimmed) return null;
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric) || numeric <= 0) return null;
    if (!/[eE]/.test(trimmed)) return trimmed;
    return numeric.toFixed(9).replace(/\.?0+$/, "");
  }
  if (!Number.isFinite(amount) || amount <= 0) return null;
  // Solana Pay spec forbids scientific notation; format up to 9 decimals cleanly.
  return amount.toFixed(9).replace(/\.?0+$/, "");
}

/**
 * Constructs a standard Solana Pay Transfer Request URI:
 * `solana:<recipient>?amount=...&spl-token=...&label=...&message=...`
 */
export function buildSolanaPayUri({
  recipient,
  amount,
  splTokenMint,
  label,
  message,
  memo,
  reference,
}: SolanaPayUriParams): string {
  const cleanRecipient = recipient.trim();
  if (!isValidSolanaAddress(cleanRecipient)) {
    throw new Error("Invalid Solana recipient address for Solana Pay URI.");
  }

  const params = new URLSearchParams();

  if (amount !== undefined) {
    const formattedAmount = formatSolanaPayAmount(amount);
    if (formattedAmount) {
      params.set("amount", formattedAmount);
    }
  }

  // Native SOL transfers MUST NOT include `spl-token` per the Solana Pay spec.
  if (
    splTokenMint &&
    splTokenMint.trim() !== SOL_MINT &&
    isValidSolanaAddress(splTokenMint)
  ) {
    params.set("spl-token", splTokenMint.trim());
  }

  if (reference && isValidSolanaAddress(reference)) {
    params.set("reference", reference.trim());
  }

  if (label) {
    params.set("label", sanitizeText(label, 80));
  }

  if (message) {
    params.set("message", sanitizeText(message, 180));
  }

  if (memo) {
    params.set("memo", sanitizeText(memo, 120));
  }

  const query = params.toString();
  return query ? `solana:${cleanRecipient}?${query}` : `solana:${cleanRecipient}`;
}

function buildActionQueryString(params: DialectBlinkParams): string {
  const query = new URLSearchParams();

  if (params.mint && isValidSolanaAddress(params.mint)) {
    query.set("mint", params.mint.trim());
  }
  if (params.to) query.set("to", sanitizeText(params.to, 60));
  if (params.from) query.set("from", sanitizeText(params.from, 60));
  if (params.msg) query.set("msg", sanitizeText(params.msg, 220));
  if (params.occ && VALID_OCCASIONS.has(params.occ)) {
    query.set("occ", params.occ);
  }
  if (
    typeof params.amountUsd === "number" &&
    Number.isFinite(params.amountUsd) &&
    params.amountUsd > 0
  ) {
    query.set("amountUsd", String(Math.round(params.amountUsd * 100) / 100));
  }
  if (params.recipient && isValidSolanaAddress(params.recipient)) {
    query.set("recipient", params.recipient.trim());
  }

  return query.toString();
}

/**
 * Constructs the direct Sunwrap Solana Actions API URL (`/api/actions/gift?...`).
 */
export function buildActionApiUrl(
  origin: string,
  params: DialectBlinkParams
): string {
  const baseOrigin = normalizeOrigin(origin);
  const qs = buildActionQueryString(params);
  return qs
    ? `${baseOrigin}/api/actions/gift?${qs}`
    : `${baseOrigin}/api/actions/gift`;
}

/**
 * Constructs the canonical `solana-action:` URI for Blink-compatible wallets
 * (Phantom, Backpack, Solflare) pointing to Sunwrap's `/api/actions/gift` endpoint.
 */
export function buildSolanaActionUri(
  origin: string,
  params: DialectBlinkParams
): string {
  return `solana-action:${buildActionApiUrl(origin, params)}`;
}

/**
 * Generates a shareable Sunwrap interactive Blink Card URL (`/blink?...`)
 * powered live by `/api/actions/gift` and `/actions.json`.
 */
export function buildDialectBlinkUrl(
  origin: string,
  params: DialectBlinkParams
): string {
  const baseOrigin = normalizeOrigin(origin);
  const qs = buildActionQueryString(params);
  return qs ? `${baseOrigin}/blink?${qs}` : `${baseOrigin}/blink`;
}
