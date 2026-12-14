import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  unpackAccount,
  unpackMint,
} from "@solana/spl-token";
import { Connection, PublicKey } from "@solana/web3.js";
import { type NextRequest } from "next/server";
import { createServerSolanaConnection } from "@/lib/solana-rpc-server";
import { CURATED_GIFTS_BY_MINT, SOL_MINT } from "@/lib/curated-gifts";
import { isValidSolanaAddress } from "@/lib/solana-envelope";
import {
  ESTIMATED_TX_FEE_LAMPORTS,
  formatRawTokenAmount,
} from "@/lib/solana-tx";

export const dynamic = "force-dynamic";

export type EnvelopeRpcStatus = "ok" | "rate-limited" | "unavailable";

export interface EnvelopeBalanceResponse {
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
  rpcStatus: EnvelopeRpcStatus;
  checkedAt: string;
  error?: string;
}

const RPC_TIMEOUT_MS = 12000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("RPC request timed out"));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function classifyRpcError(err: unknown): EnvelopeRpcStatus {
  const message =
    err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  if (
    message.includes("429") ||
    message.includes("too many requests") ||
    message.includes("rate limit") ||
    message.includes("ratelimit")
  ) {
    return "rate-limited";
  }
  return "unavailable";
}

function createServerRpcConnection(): Connection {
  // Resilient upstream chain: configured Helius/RPC -> publicnode -> mainnet-beta.
  return createServerSolanaConnection("confirmed");
}

/**
 * GET /api/solana/envelope-balance?pubkey=<base58>&mint=<mint>&tx=<optionalSig>
 *
 * Inspects live on-chain SOL lamports and SPL / Token-2022 balance of an ephemeral
 * gift envelope. Gracefully degrades on public RPC 429s and never returns HTTP 500.
 */
export async function GET(request: NextRequest) {
  const checkedAt = new Date().toISOString();
  const searchParams = request.nextUrl.searchParams;
  const pubkeyParam = searchParams.get("pubkey")?.trim() ?? "";
  const mintParam = searchParams.get("mint")?.trim() || SOL_MINT;
  const txHint = searchParams.get("tx")?.trim() || null;

  const curated = CURATED_GIFTS_BY_MINT.get(mintParam);
  const fallbackDecimals = curated?.decimals ?? (mintParam === SOL_MINT ? 9 : 6);

  if (!isValidSolanaAddress(pubkeyParam)) {
    const body: EnvelopeBalanceResponse = {
      pubkey: pubkeyParam,
      mint: mintParam,
      solBalance: 0,
      solLamports: "0",
      tokenBalance: 0,
      rawTokenBalance: "0",
      decimals: fallbackDecimals,
      tokenProgram: mintParam === SOL_MINT ? "native" : "unknown",
      isFunded: false,
      isClaimed: false,
      rpcStatus: "unavailable",
      checkedAt,
      error: "Missing or invalid Solana envelope public key.",
    };
    return Response.json(body, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!isValidSolanaAddress(mintParam)) {
    const body: EnvelopeBalanceResponse = {
      pubkey: pubkeyParam,
      mint: mintParam,
      solBalance: 0,
      solLamports: "0",
      tokenBalance: 0,
      rawTokenBalance: "0",
      decimals: 6,
      tokenProgram: "unknown",
      isFunded: false,
      isClaimed: false,
      rpcStatus: "unavailable",
      checkedAt,
      error: "Invalid Solana token mint address.",
    };
    return Response.json(body, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const envelopePk = new PublicKey(pubkeyParam);
  const mintPk = new PublicKey(mintParam);
  const connection = createServerRpcConnection();

  try {
    let solLamports = 0;
    let rawTokenAmount = BigInt(0);
    let decimals = fallbackDecimals;
    let tokenProgram: EnvelopeBalanceResponse["tokenProgram"] =
      mintParam === SOL_MINT ? "native" : "unknown";
    let isFunded = false;

    if (mintParam === SOL_MINT) {
      const accountInfo = await withTimeout(
        connection.getAccountInfo(envelopePk, "confirmed"),
        RPC_TIMEOUT_MS
      );
      solLamports = accountInfo?.lamports ?? 0;
      rawTokenAmount = BigInt(solLamports);
      decimals = 9;
      isFunded = solLamports > ESTIMATED_TX_FEE_LAMPORTS;
    } else {
      // Derive both classic SPL and Token-2022 ATAs offline so we fetch envelope SOL,
      // mint owner/decimals, and both candidate ATAs in ONE single RPC round-trip!
      const classicAta = getAssociatedTokenAddressSync(
        mintPk,
        envelopePk,
        true,
        TOKEN_PROGRAM_ID
      );
      const token2022Ata = getAssociatedTokenAddressSync(
        mintPk,
        envelopePk,
        true,
        TOKEN_2022_PROGRAM_ID
      );

      const [
        envelopeAccountInfo,
        mintAccountInfo,
        classicAtaInfo,
        token2022AtaInfo,
      ] = await withTimeout(
        connection.getMultipleAccountsInfo(
          [envelopePk, mintPk, classicAta, token2022Ata],
          "confirmed"
        ),
        RPC_TIMEOUT_MS
      );

      solLamports = envelopeAccountInfo?.lamports ?? 0;

      let tokenProgramId = TOKEN_PROGRAM_ID;
      let activeAta = classicAta;
      let activeAtaInfo = classicAtaInfo;

      if (mintAccountInfo) {
        if (mintAccountInfo.owner.equals(TOKEN_2022_PROGRAM_ID)) {
          tokenProgramId = TOKEN_2022_PROGRAM_ID;
          tokenProgram = "token-2022";
          activeAta = token2022Ata;
          activeAtaInfo = token2022AtaInfo;
        } else if (mintAccountInfo.owner.equals(TOKEN_PROGRAM_ID)) {
          tokenProgramId = TOKEN_PROGRAM_ID;
          tokenProgram = "spl-token";
        }

        try {
          const parsedMint = unpackMint(mintPk, mintAccountInfo, tokenProgramId);
          decimals = parsedMint.decimals;
        } catch {
          // Keep curated / fallback decimals if mint data couldn't be unpacked.
        }
      }

      if (activeAtaInfo) {
        try {
          const parsedAta = unpackAccount(
            activeAta,
            activeAtaInfo,
            tokenProgramId
          );
          rawTokenAmount = parsedAta.amount;
        } catch {
          rawTokenAmount = BigInt(0);
        }
      }

      isFunded = rawTokenAmount > BigInt(0);
    }

    // Distinguish claimed vs never-funded when current gift balance is zero.
    // Only query signature history when txHint is present or account existed/had SOL,
    // avoiding unnecessary public RPC calls for fresh unfunded envelopes.
    let isClaimed = false;
    if (!isFunded && (txHint || solLamports > 0)) {
      try {
        const signatures = await withTimeout(
          connection.getSignaturesForAddress(envelopePk, { limit: 2 }),
          4500
        );
        if (signatures.length > 0) {
          isClaimed = true;
        }
      } catch {
        // Fallback cleanly if signature lookup is rate-limited on public RPC.
        if (txHint && solLamports === 0) {
          isClaimed = true;
        }
      }
    }

    const solBalance = solLamports / 1e9;
    const tokenBalance =
      mintParam === SOL_MINT
        ? solBalance
        : Number(formatRawTokenAmount(rawTokenAmount, decimals, Math.min(decimals, 9)));

    const body: EnvelopeBalanceResponse = {
      pubkey: pubkeyParam,
      mint: mintParam,
      solBalance,
      solLamports: String(solLamports),
      tokenBalance: Number.isFinite(tokenBalance) ? tokenBalance : 0,
      rawTokenBalance: rawTokenAmount.toString(),
      decimals,
      tokenProgram,
      isFunded,
      isClaimed,
      rpcStatus: "ok",
      checkedAt,
    };

    return Response.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const rpcStatus = classifyRpcError(err);
    const body: EnvelopeBalanceResponse = {
      pubkey: pubkeyParam,
      mint: mintParam,
      solBalance: 0,
      solLamports: "0",
      tokenBalance: 0,
      rawTokenBalance: "0",
      decimals: fallbackDecimals,
      tokenProgram: mintParam === SOL_MINT ? "native" : "unknown",
      isFunded: false,
      isClaimed: false,
      rpcStatus,
      checkedAt,
      error:
        rpcStatus === "rate-limited"
          ? "Solana public RPC is temporarily busy. Please refresh in a few seconds."
          : "Could not reach Solana RPC right now. Please try again shortly.",
    };

    // Never return HTTP 500 on transient public RPC errors.
    return Response.json(body, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
