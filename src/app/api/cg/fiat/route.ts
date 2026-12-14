import { jsonWithCache } from "@/lib/cache";
import { getFiatRates, UpstreamApiError } from "@/lib/coingecko";

export async function GET() {
  try {
    const rates = await getFiatRates();
    return jsonWithCache(rates, { sMaxAge: 120, staleWhileRevalidate: 300 });
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.status : 502;
    return jsonWithCache(
      {
        error: "Unable to fetch live fiat rates from CoinGecko",
        detail: err instanceof Error ? err.message : "Unknown upstream error",
      },
      { status: status >= 400 && status < 600 ? status : 502 }
    );
  }
}
