import {
  ACCOUNT_SIZE,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  getTransferFeeAmount,
  unpackAccount,
  unpackMint,
} from "@solana/spl-token";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  VersionedTransaction,
  type Commitment,
} from "@solana/web3.js";
import bs58 from "bs58";
import { SOL_MINT } from "./curated-gifts";

/**
 * Same-origin JSON-RPC proxy route. Browsers always talk to this route (never directly
 * to Solana public RPCs, which 403 any request carrying a browser `Origin` header).
 */
export const SOLANA_RPC_PROXY_PATH = "/api/solana/rpc";

/**
 * Secret-free public mainnet RPCs, fastest first (live-verified: publicnode answers
 * `getAccountInfo` / `getLatestBlockhash` with 200 OK; mainnet-beta is last resort).
 */
export const PUBLIC_SOLANA_RPC_FALLBACKS = [
  "https://solana-rpc.publicnode.com",
  "https://api.mainnet-beta.solana.com",
] as const;

export const DEFAULT_SOLANA_RPC_URL: string = PUBLIC_SOLANA_RPC_FALLBACKS[0];

/** Public WebSocket endpoint for optional browser subscriptions (the HTTP proxy has no WS). */
export const PUBLIC_SOLANA_WS_URL = "wss://solana-rpc.publicnode.com";

/**
 * 0.003 SOL recipient gas & ATA rent stipend attached to SPL/Token-2022 gift envelopes
 * so even a brand-new recipient with 0 SOL can unwrap and claim gaslessly.
 */
export const DEFAULT_GAS_STIPEND_LAMPORTS = 3_000_000;

/** Standard Solana base fee for a single-signature transaction (5,000 lamports). */
export const ESTIMATED_TX_FEE_LAMPORTS = 5_000;

/** Minimum rent-exempt lamports for a 0-byte system account (~0.00089088 SOL). */
export const SYSTEM_ACCOUNT_RENT_EXEMPT_MINIMUM = 890_880;

const JUPITER_ULTRA_ORDER_URL = "https://api.jup.ag/ultra/v1/order";
const JUPITER_ULTRA_EXECUTE_URL = "https://api.jup.ag/ultra/v1/execute";
const JUPITER_SWAP_ENDPOINTS = [
  "https://api.jup.ag/swap/v1",
  "https://lite-api.jup.ag/swap/v1",
] as const;

export interface DetectedMintInfo {
  programId: PublicKey;
  isToken2022: boolean;
  decimals: number | null;
}

export interface BuildFundEnvelopeParams {
  connection: Connection;
  payerPubkey: PublicKey | string;
  envelopePubkey: PublicKey | string;
  mint: string;
  decimals: number;
  rawTokenAmount: bigint | string | number;
  /** Gas/rent stipend for SPL/Token-2022 gifts (defaults to 0.003 SOL = 3,000,000 lamports). */
  gasStipendLamports?: number;
  /** Display symbol used in friendly pre-flight balance errors (e.g. `GLDx`). */
  symbol?: string;
  /** Run a pre-flight wallet balance check before building (defaults to true). */
  checkBalance?: boolean;
}

export interface BuildFundEnvelopeResult {
  transaction: Transaction;
  blockhash: string;
  lastValidBlockHeight: number;
  tokenProgramId: PublicKey | null;
  envelopeAta: PublicKey | null;
  gasStipendLamports: number;
  resolvedDecimals: number;
}

export interface BuildClaimEnvelopeParams {
  connection: Connection;
  claimSecretBase58: string;
  recipientPubkey: PublicKey | string;
  mint: string;
  decimals: number;
}

export interface BuildClaimEnvelopeResult {
  transaction: Transaction;
  blockhash: string;
  lastValidBlockHeight: number;
  envelopePubkey: PublicKey;
  claimedRawTokenAmount: bigint;
  claimedSolLamports: number;
  tokenProgramId: PublicKey | null;
  /** True: transaction is already signed by the ephemeral envelope keypair (0 SOL needed by recipient). */
  alreadySignedByEnvelope: true;
}

export interface BuildJupiterCashoutSwapParams {
  inputMint: string;
  outputMint: string;
  rawAmount: string | bigint;
  takerPubkey: string;
  slippageBps?: number;
}

export interface JupiterCashoutSwapResult {
  transaction: VersionedTransaction;
  transactionBase64: string;
  provider: "jupiter-ultra" | "jupiter-swap-v1";
  requestId?: string;
  inAmount: string;
  outAmount: string;
  outUsdValue: number | null;
  priceImpactPct: number | null;
  routeLabel: string;
}

export interface ExecuteJupiterUltraParams {
  signedTransactionBase64: string;
  requestId: string;
}

export interface ExecuteJupiterUltraResult {
  status: string;
  signature?: string;
  error?: string;
}

/**
 * Returns the Solana JSON-RPC endpoint for the current runtime.
 *
 * - Browser: ALWAYS the absolute same-origin proxy `${origin}/api/solana/rpc`
 *   (`@solana/web3.js` requires an absolute http(s) URL). The proxy prefers the
 *   private RPC configured server-side (Helius etc.) and fails over to public RPCs,
 *   so API keys never ship in the client bundle and browsers never hit 403/429.
 * - Server: a secret-free public default. Server routes should prefer
 *   `createServerSolanaConnection()` from `solana-rpc-server.ts` (with failover).
 */
export function getSolanaRpcEndpoint(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${SOLANA_RPC_PROXY_PATH}`;
  }
  return DEFAULT_SOLANA_RPC_URL;
}

/**
 * Creates a Solana `Connection` pointed at the runtime-appropriate RPC endpoint.
 */
export function getSolanaConnection(commitment: Commitment = "confirmed"): Connection {
  return new Connection(getSolanaRpcEndpoint(), {
    commitment,
    wsEndpoint: PUBLIC_SOLANA_WS_URL,
  });
}

/** Lamports reserved for a classic/Token-2022 ATA rent deposit (~0.00204 SOL + headroom). */
const ESTIMATED_ATA_RENT_LAMPORTS = 2_100_000;

const SWAP_OR_ALTERNATIVE_HINT =
  "Swap to it first, gift SOL or USDC instead, or share an X Blink to swap-and-gift directly from SOL.";

/**
 * Converts raw RPC / wallet / web3.js errors into warm, plain-English copy so users
 * never see `{"jsonrpc":"2.0",...}` blobs or stack-trace jargon.
 */
export function formatFriendlySolanaError(
  err: unknown,
  fallback = "Something went wrong talking to Solana. Please try again in a moment."
): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "";
  const name = err instanceof Error ? err.name : "";
  const msg = raw.toLowerCase();

  if (!raw) return fallback;

  if (
    name === "WalletSignTransactionError" ||
    (name === "WalletSendTransactionError" && /reject|cancel|declin/.test(msg)) ||
    /user rejected|rejected the request|request rejected|user denied|cancelled|canceled|declined/.test(msg)
  ) {
    return "You cancelled the request in your wallet. Nothing was sent.";
  }
  if (/\b403\b|access forbidden|forbidden/.test(msg)) {
    return "Solana's public network blocked that request. Please refresh the page and try again.";
  }
  if (/\b429\b|too many requests|rate.?limit|-32005|network is busy/.test(msg)) {
    return "Solana's network is busy right now. Please try again in a few seconds.";
  }
  if (/blockhash not found|block height exceeded|expired|blockheightexceeded/.test(msg)) {
    return "The transaction expired before it confirmed. Nothing was charged, please try again.";
  }
  if (
    /insufficient funds|insufficient lamports|insufficientfunds|attempt to debit an account but found no record of a prior credit|custom program error: 0x1\b/.test(
      msg
    )
  ) {
    return "Your wallet doesn't have enough balance (including a little SOL for network fees) to complete this gift.";
  }
  if (/failed to fetch|networkerror|network request failed|timed out|timeout|econn|enotfound/.test(msg)) {
    return "Couldn't reach the Solana network. Check your connection and try again.";
  }
  if (/wallet not connected|walletnotconnected|wallet not ready/.test(msg)) {
    return "Please connect your Solana wallet first.";
  }
  if (/"jsonrpc"|\{\s*"|failed to get info about account|failed to get|simulation failed|transaction simulation/.test(msg)) {
    return fallback;
  }
  // Clean, human-authored messages pass through (but never huge blobs).
  return raw.length > 240 ? fallback : raw;
}

/**
 * Confirms a signature by HTTP polling (`getSignatureStatuses` + `getBlockHeight`),
 * so confirmation works through the same-origin HTTP proxy without WebSockets.
 */
export async function confirmSignatureByPolling(
  connection: Connection,
  signature: string,
  {
    lastValidBlockHeight,
    timeoutMs = 90_000,
    intervalMs = 1_500,
  }: { lastValidBlockHeight?: number; timeoutMs?: number; intervalMs?: number } = {}
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;

  while (Date.now() < deadline) {
    attempt += 1;
    try {
      const { value } = await connection.getSignatureStatuses([signature]);
      const status = value[0];
      if (status?.err) {
        throw new Error(
          `Transaction failed on-chain: ${JSON.stringify(status.err)}`
        );
      }
      if (
        status &&
        (status.confirmationStatus === "confirmed" ||
          status.confirmationStatus === "finalized")
      ) {
        return;
      }
      if (lastValidBlockHeight && attempt % 4 === 0) {
        const height = await connection.getBlockHeight("confirmed");
        if (height > lastValidBlockHeight) {
          const { value: finalValue } = await connection.getSignatureStatuses([
            signature,
          ]);
          const finalStatus = finalValue[0];
          if (finalStatus && !finalStatus.err && finalStatus.confirmationStatus) {
            return;
          }
          throw new Error("Transaction expired: block height exceeded.");
        }
      }
    } catch (err) {
      if (
        err instanceof Error &&
        /failed on-chain|block height exceeded/.test(err.message)
      ) {
        throw err;
      }
      // Transient RPC hiccup: keep polling.
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(
    `Still waiting for Solana to confirm transaction ${signature.slice(0, 8)}... Check your wallet history before retrying.`
  );
}

/**
 * Browser-safe base64 to Uint8Array decoder (works in browsers, Edge, and Node without Buffer polyfills).
 */
export function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Browser-safe Uint8Array to base64 encoder.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Converts a decimal human token amount (e.g. `"0.125"`) to exact integer base units (`bigint`).
 */
export function toRawTokenAmount(
  uiAmount: string | number,
  decimals: number
): bigint {
  const safeDecimals = Math.max(0, Math.min(18, Math.trunc(decimals)));
  const str =
    typeof uiAmount === "number"
      ? uiAmount.toFixed(safeDecimals)
      : uiAmount.trim();

  if (!str || !/^\d+(\.\d+)?$/.test(str)) {
    throw new Error("Token amount must be a positive decimal number.");
  }

  const [wholePart, fracPart = ""] = str.split(".");
  const paddedFrac = fracPart.slice(0, safeDecimals).padEnd(safeDecimals, "0");
  const combined = `${wholePart}${paddedFrac}`.replace(/^0+/, "") || "0";
  return BigInt(combined);
}

/**
 * Formats integer raw token base units into a clean human-readable decimal string.
 */
export function formatRawTokenAmount(
  rawAmount: bigint | string,
  decimals: number,
  maxFractionDigits = 6
): string {
  const value = typeof rawAmount === "bigint" ? rawAmount : BigInt(rawAmount);
  const ZERO = BigInt(0);
  if (value === ZERO) return "0";
  const safeDecimals = Math.max(0, Math.min(18, Math.trunc(decimals)));
  if (safeDecimals === 0) return value.toString();

  const scale = BigInt(`1${"0".repeat(safeDecimals)}`);
  const whole = value / scale;
  const frac = value % scale;
  if (frac === ZERO) return whole.toString();

  const fracPadded = frac.toString().padStart(safeDecimals, "0");
  const trimmedFrac = fracPadded
    .slice(0, Math.min(safeDecimals, maxFractionDigits))
    .replace(/0+$/, "");

  return trimmedFrac ? `${whole.toString()}.${trimmedFrac}` : whole.toString();
}

function toPublicKey(input: PublicKey | string, fieldName: string): PublicKey {
  if (input instanceof PublicKey) return input;
  try {
    return new PublicKey(input.trim());
  } catch {
    throw new Error(`Invalid Solana public key for ${fieldName}.`);
  }
}

function parseRawBigInt(value: bigint | string | number): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error("Transfer amount must be greater than zero.");
    }
    return BigInt(Math.floor(value));
  }
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error("Raw token amount must be a positive integer string.");
  }
  return BigInt(trimmed);
}

/**
 * Inspects a Solana mint account on-chain to determine whether it is owned by
 * classic `TOKEN_PROGRAM_ID` or `TOKEN_2022_PROGRAM_ID` (used by xStocks & modern RWAs),
 * and reads its authoritative on-chain decimals.
 */
export async function detectTokenProgramId(
  connection: Connection,
  mintPubkey: PublicKey
): Promise<DetectedMintInfo> {
  const mintAccountInfo = await connection.getAccountInfo(mintPubkey, "confirmed");
  if (!mintAccountInfo) {
    throw new Error(
      `Token mint ${mintPubkey.toBase58()} was not found on Solana.`
    );
  }

  const isToken2022 = mintAccountInfo.owner.equals(TOKEN_2022_PROGRAM_ID);
  const isClassicSpl = mintAccountInfo.owner.equals(TOKEN_PROGRAM_ID);

  if (!isToken2022 && !isClassicSpl) {
    throw new Error(
      `Mint ${mintPubkey.toBase58()} is not owned by the SPL Token or Token-2022 program.`
    );
  }

  const programId = isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  let decimals: number | null = null;
  try {
    const parsedMint = unpackMint(mintPubkey, mintAccountInfo, programId);
    decimals = parsedMint.decimals;
  } catch {
    decimals = null;
  }

  return { programId, isToken2022, decimals };
}

/**
 * Builds an unsigned Solana transaction that funds a fresh non-custodial Magic Claim Envelope.
 *
 * - Native SOL (`SOL_MINT`): single `SystemProgram.transfer` to `envelopePubkey`.
 * - SPL / Token-2022: inspects mint owner dynamically so both classic SPL tokens and
 *   Token-2022 assets (e.g. BackedFi xStocks) work cleanly:
 *   1. Transfers a `0.003 SOL` gas/rent stipend to `envelopePubkey` (recipient needs 0 SOL!).
 *   2. Creates the envelope's Associated Token Account idempotently with the detected token program.
 *   3. Transfers `rawTokenAmount` with `createTransferCheckedInstruction`.
 */
export async function buildFundEnvelopeTransaction({
  connection,
  payerPubkey,
  envelopePubkey,
  mint,
  decimals,
  rawTokenAmount,
  gasStipendLamports = DEFAULT_GAS_STIPEND_LAMPORTS,
  symbol,
  checkBalance = true,
}: BuildFundEnvelopeParams): Promise<BuildFundEnvelopeResult> {
  const payer = toPublicKey(payerPubkey, "payerPubkey");
  const envelope = toPublicKey(envelopePubkey, "envelopePubkey");
  const rawAmount = parseRawBigInt(rawTokenAmount);

  if (rawAmount <= BigInt(0)) {
    throw new Error("Gift amount must be greater than zero.");
  }

  const tx = new Transaction();

  if (mint === SOL_MINT) {
    if (rawAmount > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error("SOL gift amount exceeds safe integer range.");
    }
    const lamports = Number(rawAmount);
    if (lamports < SYSTEM_ACCOUNT_RENT_EXEMPT_MINIMUM + ESTIMATED_TX_FEE_LAMPORTS) {
      throw new Error(
        "Native SOL gift envelopes need at least 0.001 SOL to stay rent-exempt and cover the recipient claim fee."
      );
    }

    if (checkBalance) {
      const payerLamports = await connection.getBalance(payer, "confirmed");
      const neededLamports = lamports + ESTIMATED_TX_FEE_LAMPORTS;
      if (payerLamports < neededLamports) {
        throw new Error(
          `Your connected wallet doesn't hold enough SOL yet (needed: ${formatRawTokenAmount(
            BigInt(neededLamports),
            9
          )} SOL including network fee, you have ${formatRawTokenAmount(
            BigInt(payerLamports),
            9
          )} SOL). Top up SOL or lower the gift amount.`
        );
      }
    }

    tx.add(
      SystemProgram.transfer({
        fromPubkey: payer,
        toPubkey: envelope,
        lamports,
      })
    );

    const { blockhash, lastValidBlockHeight } =
      await connection.getLatestBlockhash("confirmed");
    tx.feePayer = payer;
    tx.recentBlockhash = blockhash;
    tx.lastValidBlockHeight = lastValidBlockHeight;

    return {
      transaction: tx,
      blockhash,
      lastValidBlockHeight,
      tokenProgramId: null,
      envelopeAta: null,
      gasStipendLamports: 0,
      resolvedDecimals: 9,
    };
  }

  const mintPubkey = toPublicKey(mint, "mint");
  const { programId, decimals: onChainDecimals } = await detectTokenProgramId(
    connection,
    mintPubkey
  );
  const resolvedDecimals = onChainDecimals ?? decimals;

  const giverAta = getAssociatedTokenAddressSync(
    mintPubkey,
    payer,
    false,
    programId
  );
  const envelopeAta = getAssociatedTokenAddressSync(
    mintPubkey,
    envelope,
    false,
    programId
  );

  const safeStipend = Math.max(0, Math.trunc(gasStipendLamports));

  // 0. Pre-flight: make sure the giver actually holds the token + enough SOL for
  //    stipend, envelope ATA rent, and fee, so users get plain English instead of
  //    an opaque simulation failure from the wallet.
  if (checkBalance) {
    const label = symbol?.trim() || "this token";
    const [giverAtaInfo, payerInfo] = await connection.getMultipleAccountsInfo(
      [giverAta, payer],
      "confirmed"
    );

    let heldRaw = BigInt(0);
    if (giverAtaInfo) {
      try {
        heldRaw = unpackAccount(giverAta, giverAtaInfo, programId).amount;
      } catch {
        heldRaw = BigInt(0);
      }
    }

    if (heldRaw < rawAmount) {
      const needed = formatRawTokenAmount(rawAmount, resolvedDecimals);
      const held = formatRawTokenAmount(heldRaw, resolvedDecimals);
      throw new Error(
        `Your connected wallet doesn't hold enough ${label} yet (needed: ${needed} ${label}, you have ${held}). ${SWAP_OR_ALTERNATIVE_HINT.replace(
          "Swap to it first",
          `Swap to ${label} first`
        )}`
      );
    }

    const payerLamports = payerInfo?.lamports ?? 0;
    const neededLamports =
      safeStipend + ESTIMATED_ATA_RENT_LAMPORTS + ESTIMATED_TX_FEE_LAMPORTS;
    if (payerLamports < neededLamports) {
      throw new Error(
        `You have the ${label}, but your wallet needs about ${formatRawTokenAmount(
          BigInt(neededLamports),
          9,
          4
        )} SOL for the recipient's gas stipend, the envelope token account, and network fees (you have ${formatRawTokenAmount(
          BigInt(payerLamports),
          9,
          4
        )} SOL). Top up a little SOL and try again.`
      );
    }
  }

  // 1. Fund envelope with SOL gas/rent stipend so recipient needs 0 SOL to claim.
  if (safeStipend > 0) {
    tx.add(
      SystemProgram.transfer({
        fromPubkey: payer,
        toPubkey: envelope,
        lamports: safeStipend,
      })
    );
  }

  // 2. Create envelope's Associated Token Account using exact detected token program ID.
  tx.add(
    createAssociatedTokenAccountIdempotentInstruction(
      payer,
      envelopeAta,
      envelope,
      mintPubkey,
      programId
    )
  );

  // 3. Transfer gift tokens from giver's ATA into the envelope's ATA.
  tx.add(
    createTransferCheckedInstruction(
      giverAta,
      mintPubkey,
      envelopeAta,
      payer,
      rawAmount,
      resolvedDecimals,
      [],
      programId
    )
  );

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");
  tx.feePayer = payer;
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;

  return {
    transaction: tx,
    blockhash,
    lastValidBlockHeight,
    tokenProgramId: programId,
    envelopeAta,
    gasStipendLamports: safeStipend,
    resolvedDecimals,
  };
}

/**
 * Reconstructs the ephemeral envelope Keypair from `claimSecretBase58`, inspects live
 * on-chain balances, transfers ALL gift tokens to `recipientPubkey` (creating the recipient's
 * ATA funded by the envelope's gas stipend if needed, supporting classic SPL & Token-2022),
 * closes the empty envelope ATA to reclaim rent, and sweeps all remaining SOL minus the
 * transaction fee cleanly to `recipientPubkey`.
 *
 * The returned transaction is ALREADY fully signed by the ephemeral envelope keypair, so even
 * a brand-new recipient with 0 SOL can submit it directly via `connection.sendRawTransaction`.
 */
export async function buildClaimEnvelopeTransaction({
  connection,
  claimSecretBase58,
  recipientPubkey,
  mint,
  decimals,
}: BuildClaimEnvelopeParams): Promise<BuildClaimEnvelopeResult> {
  let envelopeKeypair: Keypair;
  try {
    const secretBytes = bs58.decode(claimSecretBase58.trim());
    if (secretBytes.length !== 64) {
      throw new Error("Invalid key length");
    }
    envelopeKeypair = Keypair.fromSecretKey(secretBytes);
  } catch {
    throw new Error("This gift claim link is missing a valid claim secret.");
  }

  const envelopePubkey = envelopeKeypair.publicKey;
  const recipient = toPublicKey(recipientPubkey, "recipientPubkey");

  if (recipient.equals(envelopePubkey)) {
    throw new Error("Recipient address must be different from the envelope address.");
  }

  const tx = new Transaction();

  if (mint === SOL_MINT) {
    const envelopeLamports = await connection.getBalance(
      envelopePubkey,
      "confirmed"
    );
    const sweepLamports = envelopeLamports - ESTIMATED_TX_FEE_LAMPORTS;
    if (sweepLamports <= 0) {
      throw new Error(
        "This gift envelope is empty or has already been claimed."
      );
    }

    tx.add(
      SystemProgram.transfer({
        fromPubkey: envelopePubkey,
        toPubkey: recipient,
        lamports: sweepLamports,
      })
    );

    const { blockhash, lastValidBlockHeight } =
      await connection.getLatestBlockhash("confirmed");
    tx.feePayer = envelopePubkey;
    tx.recentBlockhash = blockhash;
    tx.lastValidBlockHeight = lastValidBlockHeight;
    tx.sign(envelopeKeypair);

    return {
      transaction: tx,
      blockhash,
      lastValidBlockHeight,
      envelopePubkey,
      claimedRawTokenAmount: BigInt(sweepLamports),
      claimedSolLamports: sweepLamports,
      tokenProgramId: null,
      alreadySignedByEnvelope: true,
    };
  }

  const mintPubkey = toPublicKey(mint, "mint");
  const { programId, isToken2022, decimals: onChainDecimals } =
    await detectTokenProgramId(connection, mintPubkey);
  const resolvedDecimals = onChainDecimals ?? decimals;

  const envelopeAta = getAssociatedTokenAddressSync(
    mintPubkey,
    envelopePubkey,
    false,
    programId
  );
  const recipientAta = getAssociatedTokenAddressSync(
    mintPubkey,
    recipient,
    false,
    programId
  );

  // Batch envelope SOL account + envelope ATA + recipient ATA in a single RPC call.
  const [envelopeAccountInfo, envelopeAtaInfo, recipientAtaInfo] =
    await connection.getMultipleAccountsInfo(
      [envelopePubkey, envelopeAta, recipientAta],
      "confirmed"
    );

  const envelopeLamports = envelopeAccountInfo?.lamports ?? 0;

  if (!envelopeAtaInfo) {
    throw new Error(
      "This gift envelope does not hold any gift tokens. It may have already been claimed."
    );
  }

  const parsedEnvelopeAta = unpackAccount(
    envelopeAta,
    envelopeAtaInfo,
    programId
  );
  const liveTokenAmount = parsedEnvelopeAta.amount;

  if (liveTokenAmount <= BigInt(0)) {
    throw new Error(
      "This gift envelope's token balance is zero. It has already been claimed."
    );
  }

  const recipientAtaExists = recipientAtaInfo !== null;
  const ataDataSize = Math.max(ACCOUNT_SIZE, envelopeAtaInfo.data.length);
  const expectedAtaRent = recipientAtaExists
    ? 0
    : await connection.getMinimumBalanceForRentExemption(
        ataDataSize,
        "confirmed"
      );

  const requiredLamports = ESTIMATED_TX_FEE_LAMPORTS + expectedAtaRent;
  if (envelopeLamports < requiredLamports) {
    const neededSol = (requiredLamports / 1e9).toFixed(5);
    throw new Error(
      `This envelope needs at least ${neededSol} SOL in gas stipend to create your token account and claim.`
    );
  }

  // 1. Create recipient ATA paid by the envelope's gas stipend if needed.
  if (!recipientAtaExists) {
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(
        envelopePubkey,
        recipientAta,
        recipient,
        mintPubkey,
        programId
      )
    );
  }

  // 2. Transfer ALL live gift tokens from envelope ATA to recipient ATA.
  tx.add(
    createTransferCheckedInstruction(
      envelopeAta,
      mintPubkey,
      recipientAta,
      envelopePubkey,
      liveTokenAmount,
      resolvedDecimals,
      [],
      programId
    )
  );

  // 3. Close the now-empty envelope ATA to reclaim rent directly to the recipient.
  // Skip closing only if a Token-2022 mint left withheld transfer fees on the ATA.
  let canCloseEnvelopeAta = !parsedEnvelopeAta.isFrozen;
  if (canCloseEnvelopeAta && isToken2022) {
    try {
      const feeAmount = getTransferFeeAmount(parsedEnvelopeAta);
      if (feeAmount && feeAmount.withheldAmount > BigInt(0)) {
        canCloseEnvelopeAta = false;
      }
    } catch {
      // No transfer fee extension present: safe to close.
    }
  }

  if (canCloseEnvelopeAta) {
    tx.add(
      createCloseAccountInstruction(
        envelopeAta,
        recipient,
        envelopePubkey,
        [],
        programId
      )
    );
  }

  // 4. Sweep ALL remaining SOL from envelopePubkey to recipient so envelope ends at 0 lamports.
  const sweepLamports = envelopeLamports - requiredLamports;
  if (sweepLamports > 0) {
    tx.add(
      SystemProgram.transfer({
        fromPubkey: envelopePubkey,
        toPubkey: recipient,
        lamports: sweepLamports,
      })
    );
  }

  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");
  tx.feePayer = envelopePubkey;
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  tx.sign(envelopeKeypair);

  const reclaimedRent = canCloseEnvelopeAta ? envelopeAtaInfo.lamports : 0;

  return {
    transaction: tx,
    blockhash,
    lastValidBlockHeight,
    envelopePubkey,
    claimedRawTokenAmount: liveTokenAmount,
    claimedSolLamports: sweepLamports + reclaimedRent,
    tokenProgramId: programId,
    alreadySignedByEnvelope: true,
  };
}

/**
 * Submits and confirms a pre-signed claim transaction directly via Solana RPC.
 */
export async function submitSignedClaimTransaction(
  connection: Connection,
  transaction: Transaction,
  blockhash: string,
  lastValidBlockHeight: number
): Promise<string> {
  const rawTx = transaction.serialize();
  const signature = await connection.sendRawTransaction(rawTx, {
    skipPreflight: false,
    preflightCommitment: "confirmed",
    maxRetries: 3,
  });

  void blockhash;
  await confirmSignatureByPolling(connection, signature, {
    lastValidBlockHeight,
  });

  return signature;
}

interface JupiterRoutePlanStep {
  swapInfo?: {
    label?: string;
  };
}

interface JupiterUltraOrderResponse {
  transaction?: string | null;
  requestId?: string;
  inAmount?: string;
  outAmount?: string;
  outUsdValue?: number;
  priceImpactPct?: string | number;
  router?: string;
  routePlan?: JupiterRoutePlanStep[];
  errorMessage?: string;
  error?: string;
}

interface JupiterSwapV1QuoteResponse {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  priceImpactPct?: string | number;
  swapUsdValue?: string | number;
  routePlan?: JupiterRoutePlanStep[];
}

interface JupiterSwapV1Response {
  swapTransaction?: string;
  error?: string;
}

function getServerJupiterHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (typeof window === "undefined") {
    const apiKey = process.env.JUPITER_API_KEY?.trim();
    if (apiKey) {
      headers["x-api-key"] = apiKey;
    }
  }
  return headers;
}

function extractRouteLabel(
  routePlan: JupiterRoutePlanStep[] | undefined,
  fallback: string
): string {
  if (!Array.isArray(routePlan) || routePlan.length === 0) return fallback;
  const labels = routePlan
    .map((step) => step.swapInfo?.label?.trim())
    .filter((label): label is string => Boolean(label));
  const unique = Array.from(new Set(labels));
  return unique.length > 0 ? unique.join(" -> ") : fallback;
}

function parseOptionalNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

/**
 * Prepares a real Jupiter cash-out swap transaction into USDC or SOL.
 * Tries Jupiter Ultra (`/ultra/v1/order`) first and seamlessly falls back to
 * Jupiter Swap v1 (`/swap/v1/quote` + `/swap/v1/swap`) if Ultra cannot build a transaction.
 */
export async function buildJupiterCashoutSwap({
  inputMint,
  outputMint,
  rawAmount,
  takerPubkey,
  slippageBps = 100,
}: BuildJupiterCashoutSwapParams): Promise<JupiterCashoutSwapResult> {
  const taker = toPublicKey(takerPubkey, "takerPubkey").toBase58();
  const amountStr = parseRawBigInt(rawAmount).toString();

  if (inputMint === outputMint) {
    throw new Error("Input and output tokens must be different to swap.");
  }

  const headers = getServerJupiterHeaders();

  // 1. Try Jupiter Ultra `/ultra/v1/order` first (RPC-less routing & MEV-aware).
  try {
    const ultraUrl = new URL(JUPITER_ULTRA_ORDER_URL);
    ultraUrl.searchParams.set("inputMint", inputMint);
    ultraUrl.searchParams.set("outputMint", outputMint);
    ultraUrl.searchParams.set("amount", amountStr);
    ultraUrl.searchParams.set("taker", taker);

    const ultraRes = await fetch(ultraUrl.toString(), {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (ultraRes.ok) {
      const order = (await ultraRes.json()) as JupiterUltraOrderResponse;
      if (order.transaction && typeof order.transaction === "string") {
        const tx = VersionedTransaction.deserialize(
          base64ToUint8Array(order.transaction)
        );
        return {
          transaction: tx,
          transactionBase64: order.transaction,
          provider: "jupiter-ultra",
          requestId: order.requestId,
          inAmount: order.inAmount ?? amountStr,
          outAmount: order.outAmount ?? "0",
          outUsdValue: parseOptionalNumber(order.outUsdValue),
          priceImpactPct: parseOptionalNumber(order.priceImpactPct),
          routeLabel: extractRouteLabel(
            order.routePlan,
            order.router ? `Jupiter Ultra (${order.router})` : "Jupiter Ultra"
          ),
        };
      }
    }
  } catch {
    // Fall through cleanly to Jupiter Swap v1.
  }

  // 2. Fallback to Jupiter Swap v1 (`/swap/v1/quote` + `/swap/v1/swap`).
  let lastError = "Jupiter swap route is currently unavailable for this token.";

  for (const baseUrl of JUPITER_SWAP_ENDPOINTS) {
    try {
      const quoteUrl = new URL(`${baseUrl}/quote`);
      quoteUrl.searchParams.set("inputMint", inputMint);
      quoteUrl.searchParams.set("outputMint", outputMint);
      quoteUrl.searchParams.set("amount", amountStr);
      quoteUrl.searchParams.set(
        "slippageBps",
        String(Math.max(10, Math.min(2500, Math.trunc(slippageBps))))
      );

      const quoteRes = await fetch(quoteUrl.toString(), {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(8000),
      });

      if (!quoteRes.ok) {
        lastError = `Jupiter quote returned HTTP ${quoteRes.status}.`;
        continue;
      }

      const quote = (await quoteRes.json()) as JupiterSwapV1QuoteResponse;
      if (!quote.outAmount || quote.outAmount === "0") {
        lastError = "No liquid Jupiter swap route was found for this amount.";
        continue;
      }

      const swapRes = await fetch(`${baseUrl}/swap`, {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          quoteResponse: quote,
          userPublicKey: taker,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: "auto",
        }),
        signal: AbortSignal.timeout(9000),
      });

      if (!swapRes.ok) {
        lastError = `Jupiter swap builder returned HTTP ${swapRes.status}.`;
        continue;
      }

      const swapData = (await swapRes.json()) as JupiterSwapV1Response;
      if (!swapData.swapTransaction) {
        lastError =
          swapData.error || "Jupiter did not return a signable transaction.";
        continue;
      }

      const tx = VersionedTransaction.deserialize(
        base64ToUint8Array(swapData.swapTransaction)
      );

      return {
        transaction: tx,
        transactionBase64: swapData.swapTransaction,
        provider: "jupiter-swap-v1",
        inAmount: quote.inAmount ?? amountStr,
        outAmount: quote.outAmount,
        outUsdValue: parseOptionalNumber(quote.swapUsdValue),
        priceImpactPct: parseOptionalNumber(quote.priceImpactPct),
        routeLabel: extractRouteLabel(quote.routePlan, "Jupiter Swap v1"),
      };
    } catch (err) {
      lastError =
        err instanceof Error ? err.message : "Failed to reach Jupiter Swap API.";
    }
  }

  throw new Error(lastError);
}

/**
 * Executes a wallet-signed Jupiter Ultra order directly via `/ultra/v1/execute`
 * (RPC-less landing with Jupiter's Ultra infrastructure).
 */
export async function executeJupiterUltraOrder({
  signedTransactionBase64,
  requestId,
}: ExecuteJupiterUltraParams): Promise<ExecuteJupiterUltraResult> {
  const res = await fetch(JUPITER_ULTRA_EXECUTE_URL, {
    method: "POST",
    headers: {
      ...getServerJupiterHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      signedTransaction: signedTransactionBase64,
      requestId,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const data = (await res.json()) as ExecuteJupiterUltraResult;
  if (!res.ok) {
    throw new Error(data.error || `Jupiter Ultra execute failed (${res.status}).`);
  }
  return data;
}
