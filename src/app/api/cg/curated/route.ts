import { jsonWithCache } from "@/lib/cache";
import { getCuratedGiftAssets, UpstreamApiError } from "@/lib/coingecko";

export async function GET() {
  try {
    const shelf = await getCuratedGiftAssets();
    return jsonWithCache(shelf, { sMaxAge: 45, staleWhileRevalidate: 120 });
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.status : 502;
    return jsonWithCache(
      {
        error: "Unable to load live curated Solana gift shelf from CoinGecko",
        detail: err instanceof Error ? err.message : "Unknown upstream error",
      },
      { status: status >= 400 && status < 600 ? status : 502 }
    );
  }
}
