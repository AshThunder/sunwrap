import type { NextRequest } from "next/server";
import { z } from "zod";
import { jsonWithCache } from "@/lib/cache";
import { isValidSolanaAddress } from "@/lib/coingecko";
import { SOL_MINT, USDC_MINT } from "@/lib/curated-gifts";
import { getJupiterQuote, tokenAmountToRawUnits } from "@/lib/jupiter";

const quoteQuerySchema = z.object({
  inputMint: z
    .string()
    .trim()
    .refine(isValidSolanaAddress, "inputMint must be a valid Solana address"),
  outputMint: z
    .string()
    .trim()
    .refine(isValidSolanaAddress, "outputMint must be a valid Solana address")
    .optional(),
  amount: z
    .string()
    .trim()
    .regex(/^\d+$/, "amount must be a base-unit integer string")
    .optional(),
  amountUsd: z.coerce.number().finite().positive().max(100_000).optional(),
  priceUsd: z.coerce.number().finite().positive().optional(),
  decimals: z.coerce.number().int().min(0).max(12).optional(),
  slippageBps: z.coerce.number().int().min(1).max(2000).default(50),
});

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const parsed = quoteQuerySchema.safeParse({
    inputMint: sp.get("inputMint") ?? "",
    outputMint: sp.get("outputMint") ?? undefined,
    amount: sp.get("amount") ?? undefined,
    amountUsd: sp.get("amountUsd") ?? undefined,
    priceUsd: sp.get("priceUsd") ?? undefined,
    decimals: sp.get("decimals") ?? undefined,
    slippageBps: sp.get("slippageBps") ?? 50,
  });

  if (!parsed.success) {
    return jsonWithCache(
      {
        error: "Invalid Jupiter quote parameters",
        issues: parsed.error.issues.map((i) => i.message),
      },
      { status: 400 }
    );
  }

  const { inputMint, slippageBps } = parsed.data;
  const outputMint =
    parsed.data.outputMint ?? (inputMint === USDC_MINT ? SOL_MINT : USDC_MINT);

  if (inputMint === outputMint) {
    return jsonWithCache(
      { error: "inputMint and outputMint must be different Solana mints" },
      { status: 400 }
    );
  }

  let rawAmount = parsed.data.amount;
  if (!rawAmount) {
    if (
      parsed.data.amountUsd &&
      parsed.data.priceUsd &&
      parsed.data.decimals !== undefined
    ) {
      rawAmount = tokenAmountToRawUnits(
        parsed.data.amountUsd / parsed.data.priceUsd,
        parsed.data.decimals
      );
    } else {
      return jsonWithCache(
        {
          error:
            "Provide either base-unit `amount` OR (`amountUsd`, `priceUsd`, and `decimals`)",
        },
        { status: 400 }
      );
    }
  }

  try {
    const quote = await getJupiterQuote({
      inputMint,
      outputMint,
      amount: rawAmount,
      slippageBps,
    });
    return jsonWithCache(quote, { sMaxAge: 15, staleWhileRevalidate: 30 });
  } catch (err) {
    return jsonWithCache(
      {
        error: "Unable to fetch live Jupiter swap quote",
        detail: err instanceof Error ? err.message : "Unknown Jupiter error",
      },
      { status: 502 }
    );
  }
}
