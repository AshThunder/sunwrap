import type { NextRequest } from "next/server";
import { z } from "zod";
import { jsonWithCache } from "@/lib/cache";
import { searchSolanaAssets, UpstreamApiError } from "@/lib/coingecko";

const querySchema = z.string().trim().max(80);

export async function GET(request: NextRequest) {
  const rawQ = request.nextUrl.searchParams.get("q") ?? "";
  const parsed = querySchema.safeParse(rawQ);

  if (!parsed.success) {
    return jsonWithCache(
      { error: "Search query must be 80 characters or fewer" },
      { status: 400 }
    );
  }

  try {
    const result = await searchSolanaAssets(parsed.data);
    return jsonWithCache(result, { sMaxAge: 30, staleWhileRevalidate: 60 });
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.status : 502;
    return jsonWithCache(
      {
        error: "Unable to search Solana tokens on CoinGecko/GeckoTerminal",
        detail: err instanceof Error ? err.message : "Unknown upstream error",
      },
      { status: status >= 400 && status < 600 ? status : 502 }
    );
  }
}
