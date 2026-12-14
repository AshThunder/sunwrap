import { cachedFetch } from "./cache";
import { SOL_MINT, USDC_MINT } from "./curated-gifts";
import type { JupiterQuoteSummary } from "./types";

const JUP_ULTRA_ORDER_URL = "https://api.jup.ag/ultra/v1/order";
const JUP_SWAP_QUOTE_URL = "https://api.jup.ag/swap/v1/quote";
const JUP_LITE_ULTRA_ORDER_URL = "https://lite-api.jup.ag/ultra/v1/order";
const JUP_LITE_SWAP_QUOTE_URL = "https://lite-api.jup.ag/swap/v1/quote";
const JUP_ULTRA_TIMEOUT_MS = 3_500;
const JUP_SWAP_TIMEOUT_MS = 3_500;

interface JupiterUltraOrderResponse {
  inputMint?: string;
  outputMint?: string;
  inAmount?: string;
  outAmount?: string;
  outUsdValue?: number;
  swapUsdValue?: number;
  priceImpactPct?: string | number;
  priceImpact?: number;
  routePlan?: Array<{
    swapInfo?: { label?: string };
  }>;
  router?: string;
  errorCode?: number;
  errorMessage?: string;
}

interface JupiterSwapQuoteResponse {
  inputMint?: string;
  outputMint?: string;
  inAmount?: string;
  outAmount?: string;
  swapUsdValue?: string | number;
  priceImpactPct?: string | number;
  routePlan?: Array<{
    swapInfo?: { label?: string };
  }>;
}

function getJupiterHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "Sunwrap/1.0",
  };
  const key = process.env.JUPITER_API_KEY?.trim();
  if (key) {
    headers["x-api-key"] = key;
  }
  return headers;
}

function parseFinite(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

function formatRouteLabel(
  routePlan?: Array<{ swapInfo?: { label?: string } }>,
  fallback = "Jupiter Route"
): string {
  if (!routePlan || routePlan.length === 0) return fallback;
  const labels = Array.from(
    new Set(
      routePlan
        .map((r) => r.swapInfo?.label)
        .filter((l): l is string => Boolean(l))
    )
  );
  return labels.length > 0 ? labels.join(" -> ") : fallback;
}

/**
 * Safely converts a human token amount into a base-unit integer string
 * without floating-point scientific notation issues (supports 5, 6, 8, 9 decimals).
 */
export function tokenAmountToRawUnits(
  humanAmount: number,
  decimals: number
): string {
  if (!Number.isFinite(humanAmount) || humanAmount <= 0) return "0";
  const clampedDecimals = Math.max(0, Math.min(12, Math.trunc(decimals)));
  const fixed = humanAmount.toFixed(clampedDecimals);
  const [wholePart, fracPart = ""] = fixed.split(".");
  const paddedFrac = fracPart.padEnd(clampedDecimals, "0").slice(0, clampedDecimals);
  const combined = `${wholePart}${paddedFrac}`.replace(/^0+/, "");
  return combined.length > 0 ? combined : "1";
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`Jupiter HTTP ${res.status}: ${txt.slice(0, 160)}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches a live Jupiter quote (trying Ultra Swap API first, then Swap v1).
 */
export async function getJupiterQuote(params: {
  inputMint: string;
  outputMint: string;
  amount: string;
  slippageBps?: number;
}): Promise<JupiterQuoteSummary> {
  const { inputMint, outputMint, amount } = params;
  const slippageBps = params.slippageBps ?? 50;

  if (!amount || amount === "0" || !/^\d+$/.test(amount)) {
    throw new Error("Invalid raw amount for Jupiter quote");
  }
  if (inputMint === outputMint) {
    throw new Error("inputMint and outputMint must differ");
  }

  const cacheKey = `jup:quote:${inputMint}:${outputMint}:${amount}:${slippageBps}`;
  const cached = await cachedFetch<JupiterQuoteSummary>(
    cacheKey,
    { ttlMs: 25_000, staleMs: 120_000 },
    async () => {
      const headers = getJupiterHeaders();

      const tryUltraHost = async (
        baseUrl: string
      ): Promise<JupiterQuoteSummary | null> => {
        try {
          const ultraUrl = new URL(baseUrl);
          ultraUrl.searchParams.set("inputMint", inputMint);
          ultraUrl.searchParams.set("outputMint", outputMint);
          ultraUrl.searchParams.set("amount", amount);

          const ultra = await fetchJsonWithTimeout<JupiterUltraOrderResponse>(
            ultraUrl.toString(),
            headers,
            JUP_ULTRA_TIMEOUT_MS
          );

          if (ultra.outAmount && !ultra.errorCode) {
            const outUsd =
              parseFinite(ultra.outUsdValue) ??
              parseFinite(ultra.swapUsdValue) ??
              (outputMint === USDC_MINT ? Number(ultra.outAmount) / 1e6 : null);

            const rawImpactPct =
              parseFinite(ultra.priceImpact) ??
              (() => {
                const p = parseFinite(ultra.priceImpactPct);
                return p !== null ? p * 100 : null;
              })();

            return {
              inputMint,
              outputMint,
              inAmount: ultra.inAmount ?? amount,
              outAmount: ultra.outAmount,
              outUsdValue: outUsd !== null ? Number(outUsd.toFixed(4)) : null,
              priceImpactPct:
                rawImpactPct !== null ? Number(Math.abs(rawImpactPct).toFixed(4)) : null,
              routeLabel: formatRouteLabel(
                ultra.routePlan,
                ultra.router ? `Jupiter Ultra (${ultra.router})` : "Jupiter Ultra"
              ),
              provider: "jupiter-ultra",
            };
          }
        } catch {
          return null;
        }
        return null;
      };

      const trySwapHost = async (
        baseUrl: string
      ): Promise<JupiterQuoteSummary | null> => {
        try {
          const swapUrl = new URL(baseUrl);
          swapUrl.searchParams.set("inputMint", inputMint);
          swapUrl.searchParams.set("outputMint", outputMint);
          swapUrl.searchParams.set("amount", amount);
          swapUrl.searchParams.set("slippageBps", String(slippageBps));

          const swap = await fetchJsonWithTimeout<JupiterSwapQuoteResponse>(
            swapUrl.toString(),
            headers,
            JUP_SWAP_TIMEOUT_MS
          );

          if (!swap.outAmount) return null;

          const outUsd =
            outputMint === USDC_MINT
              ? Number(swap.outAmount) / 1e6
              : parseFinite(swap.swapUsdValue);
          const impactDecimal = parseFinite(swap.priceImpactPct);

          return {
            inputMint,
            outputMint,
            inAmount: swap.inAmount ?? amount,
            outAmount: swap.outAmount,
            outUsdValue: outUsd !== null ? Number(outUsd.toFixed(4)) : null,
            priceImpactPct:
              impactDecimal !== null
                ? Number(Math.abs(impactDecimal * 100).toFixed(4))
                : null,
            routeLabel: formatRouteLabel(swap.routePlan, "Jupiter Swap v1"),
            provider: "jupiter-swap-v1",
          };
        } catch {
          return null;
        }
      };

      // Race Ultra primary + Lite Ultra in parallel (first valid quote wins cleanly in <3.5s),
      // then fall back to racing Swap v1 primary + Lite Swap v1 (total worst-case <= 7s).
      const raceValid = async (
        fns: Array<() => Promise<JupiterQuoteSummary | null>>
      ): Promise<JupiterQuoteSummary | null> => {
        try {
          return await Promise.any(
            fns.map(async (fn) => {
              const res = await fn();
              if (!res) throw new Error("No quote returned");
              return res;
            })
          );
        } catch {
          return null;
        }
      };

      const ultraWinner = await raceValid([
        () => tryUltraHost(JUP_ULTRA_ORDER_URL),
        () => tryUltraHost(JUP_LITE_ULTRA_ORDER_URL),
      ]);
      if (ultraWinner) return ultraWinner;

      const swapWinner = await raceValid([
        () => trySwapHost(JUP_SWAP_QUOTE_URL),
        () => trySwapHost(JUP_LITE_SWAP_QUOTE_URL),
      ]);
      if (swapWinner) return swapWinner;

      throw new Error("All Jupiter quote gateways (Ultra & Swap v1) returned no route");
    }
  );

  return cached.data;
}

/**
 * Computes real exit cash-out valuation for a gift of `$amountUsd` in `mint`:
 * - For non-USDC tokens: quotes `mint -> USDC` via Jupiter to see what a recipient actually receives today.
 * - For USDC: quotes `USDC -> SOL` via Jupiter to confirm live liquidity routing and USD value.
 */
export async function getGiftCashoutQuote(params: {
  mint: string;
  decimals: number;
  priceUsd: number | null;
  amountUsd: number;
}): Promise<JupiterQuoteSummary | null> {
  const { mint, decimals, priceUsd, amountUsd } = params;
  if (!priceUsd || priceUsd <= 0 || !Number.isFinite(amountUsd) || amountUsd <= 0) {
    return null;
  }

  const targetOutputMint = mint === USDC_MINT ? SOL_MINT : USDC_MINT;
  const tokenUnits = amountUsd / priceUsd;
  const rawAmount = tokenAmountToRawUnits(tokenUnits, decimals);

  try {
    return await getJupiterQuote({
      inputMint: mint,
      outputMint: targetOutputMint,
      amount: rawAmount,
      slippageBps: 50,
    });
  } catch {
    return null;
  }
}
