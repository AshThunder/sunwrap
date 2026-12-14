import type { NextRequest } from "next/server";
import { z } from "zod";
import { jsonWithCache } from "@/lib/cache";
import {
  getDiscoverAssets,
  UpstreamApiError,
  type DiscoverMode,
} from "@/lib/coingecko";

const modeSchema = z
  .enum(["trending", "new-pools", "risky-sample", "megafilter"])
  .default("trending");

export async function GET(request: NextRequest) {
  const rawMode = request.nextUrl.searchParams.get("mode") ?? "trending";
  const parsed = modeSchema.safeParse(rawMode);

  if (!parsed.success) {
    return jsonWithCache(
      {
        error: "Invalid discover mode",
        allowed: ["trending", "new-pools", "risky-sample", "megafilter"],
      },
      { status: 400 }
    );
  }

  try {
    const mode: DiscoverMode = parsed.data;
    const result = await getDiscoverAssets(mode);
    return jsonWithCache(result, { sMaxAge: 30, staleWhileRevalidate: 60 });
  } catch (err) {
    const status = err instanceof UpstreamApiError ? err.status : 502;
    return jsonWithCache(
      {
        error: "Unable to fetch live Solana pool discovery feed",
        detail: err instanceof Error ? err.message : "Unknown upstream error",
      },
      { status: status >= 400 && status < 600 ? status : 502 }
    );
  }
}
