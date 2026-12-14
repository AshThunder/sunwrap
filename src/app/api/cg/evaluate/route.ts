import type { NextRequest } from "next/server";
import { z } from "zod";
import { jsonWithCache } from "@/lib/cache";
import { isValidSolanaAddress, UpstreamApiError } from "@/lib/coingecko";
import { evaluateGiftToken } from "@/lib/gift-seal";

const evaluateQuerySchema = z.object({
  mint: z
    .string()
    .trim()
    .refine(
      (val) => val === "LIVE_RISKY_NEW_POOL" || isValidSolanaAddress(val),
      "mint must be a valid Solana base58 address or LIVE_RISKY_NEW_POOL"
    ),
  amountUsd: z.coerce.number().finite().positive().max(100_000).default(25),
});

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const parsed = evaluateQuerySchema.safeParse({
    mint: sp.get("mint") ?? "",
    amountUsd: sp.get("amountUsd") ?? 25,
  });

  if (!parsed.success) {
    return jsonWithCache(
      {
        error: "Invalid evaluation parameters",
        issues: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 }
    );
  }

  try {
    const evaluation = await evaluateGiftToken({
      mint: parsed.data.mint,
      amountUsd: parsed.data.amountUsd,
    });
    return jsonWithCache(evaluation, { sMaxAge: 30, staleWhileRevalidate: 60 });
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.status : 502;
    return jsonWithCache(
      {
        error: "Unable to evaluate Solana token",
        detail: err instanceof Error ? err.message : "Unknown upstream error",
      },
      { status: status >= 400 && status < 600 ? status : 502 }
    );
  }
}
