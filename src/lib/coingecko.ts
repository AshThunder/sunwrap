import Coingecko from "@coingecko/coingecko-typescript";
import { cachedFetch } from "./cache";
import {
  CURATED_GIFTS,
  CURATED_GIFTS_BY_MINT,
  SOL_MINT,
  type CuratedGiftDefinition,
} from "./curated-gifts";
import {
  FIAT_CURRENCIES,
  type ApiTier,
  type DiscoveryAssetsResponse,
  type FiatCurrency,
  type FiatRatesResponse,
  type GiftAsset,
  type GiftAssetCategory,
  type HistoricalStory,
  type HoldersTrendPoint,
  type TopHolderEntry,
} from "./types";

const CG_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const CG_PUBLIC_BASE = "https://api.coingecko.com/api/v3";
const GT_PUBLIC_BASE = "https://api.geckoterminal.com/api/v2";
const UPSTREAM_TIMEOUT_MS = 6_500;

declare global {
  var __sunwrapGtNextAt: number | undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Gently spaces unkeyed GeckoTerminal public API bursts (~600ms apart)
 * so concurrent evaluation calls don't trigger IP-level 429 throttles.
 */
async function pacePublicGtRequest(spacingMs = 600): Promise<void> {
  const now = Date.now();
  const scheduledAt = Math.max(now, globalThis.__sunwrapGtNextAt ?? now);
  globalThis.__sunwrapGtNextAt = scheduledAt + spacingMs;
  const waitMs = scheduledAt - now;
  if (waitMs > 0) {
    await sleep(waitMs);
  }
}

export class UpstreamApiError extends Error {
  status: number;
  endpoint: string;

  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.name = "UpstreamApiError";
    this.status = status;
    this.endpoint = endpoint;
  }
}

export function getCoinGeckoTier(): ApiTier {
  if (process.env.COINGECKO_PRO_API_KEY?.trim()) return "pro";
  if (process.env.COINGECKO_DEMO_API_KEY?.trim()) return "demo";
  return "public";
}

function getCoinGeckoAuth(): {
  tier: ApiTier;
  baseUrl: string;
  headers: Record<string, string>;
} {
  const proKey = process.env.COINGECKO_PRO_API_KEY?.trim();
  if (proKey) {
    return {
      tier: "pro",
      baseUrl: CG_PRO_BASE,
      headers: { "x-cg-pro-api-key": proKey },
    };
  }
  const demoKey = process.env.COINGECKO_DEMO_API_KEY?.trim();
  if (demoKey) {
    return {
      tier: "demo",
      baseUrl: CG_PUBLIC_BASE,
      headers: { "x-cg-demo-api-key": demoKey },
    };
  }
  return {
    tier: "public",
    baseUrl: CG_PUBLIC_BASE,
    headers: {},
  };
}

let sdkClientSingleton: { tier: ApiTier; client: Coingecko } | null = null;

/**
 * Reusable official `@coingecko/coingecko-typescript` SDK instance
 * configured automatically from server environment variables.
 */
export function getCoinGeckoSdkClient(): Coingecko {
  const tier = getCoinGeckoTier();
  if (sdkClientSingleton && sdkClientSingleton.tier === tier) {
    return sdkClientSingleton.client;
  }
  const client =
    tier === "pro"
      ? new Coingecko({
          proAPIKey: process.env.COINGECKO_PRO_API_KEY?.trim(),
          environment: "pro",
          maxRetries: 1,
          timeout: UPSTREAM_TIMEOUT_MS,
        })
      : new Coingecko({
          demoAPIKey: process.env.COINGECKO_DEMO_API_KEY?.trim() ?? "",
          environment: "demo",
          maxRetries: 1,
          timeout: UPSTREAM_TIMEOUT_MS,
        });
  sdkClientSingleton = { tier, client };
  return client;
}

function buildUrl(
  base: string,
  path: string,
  params?: Record<string, string | number | boolean | undefined>
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${base}${normalizedPath}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

async function fetchJsonStrict<T>(
  url: string,
  headers: Record<string, string>,
  endpointLabel: string
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "Sunwrap/1.0 (+https://coingecko.com)",
        ...headers,
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new UpstreamApiError(
        `Upstream ${endpointLabel} failed with HTTP ${res.status}: ${text.slice(0, 180)}`,
        res.status,
        endpointLabel
      );
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof UpstreamApiError) throw err;
    throw new UpstreamApiError(
      `Upstream ${endpointLabel} request error: ${err instanceof Error ? err.message : String(err)}`,
      502,
      endpointLabel
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls a CoinGecko v3 core endpoint (auto-routed to Pro or Demo/Public)
 * with a clean single retry on transient 429 / 5xx / timeout errors.
 */
export async function fetchCoinGeckoCore<T>(
  path: string,
  params?: Record<string, string | number | boolean | undefined>
): Promise<{ data: T; tier: ApiTier; endpoint: string }> {
  const { tier, baseUrl, headers } = getCoinGeckoAuth();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = buildUrl(baseUrl, normalizedPath, params);
  try {
    const data = await fetchJsonStrict<T>(url, headers, normalizedPath);
    return { data, tier, endpoint: normalizedPath };
  } catch (err) {
    if (
      err instanceof UpstreamApiError &&
      (err.status === 429 || err.status >= 500)
    ) {
      await sleep(900);
      const data = await fetchJsonStrict<T>(url, headers, normalizedPath);
      return { data, tier, endpoint: normalizedPath };
    }
    throw err;
  }
}

/**
 * Calls a CoinGecko Onchain (GeckoTerminal) endpoint.
 * `gtPath` should NOT include `/onchain` (e.g. `/networks/solana/trending_pools`).
 *
 * When keyless (`public`), uses polite pacing + bounded backoff retries on 429,
 * and uses CoinGecko's unified `/api/v3/onchain` host for endpoints known to
 * support keyless access (`trending_pools`).
 */
export async function fetchOnchain<T>(
  gtPath: string,
  params?: Record<string, string | number | boolean | undefined>,
  options?: { proOnly?: boolean }
): Promise<{ data: T; tier: ApiTier; endpoint: string }> {
  const { tier, baseUrl, headers } = getCoinGeckoAuth();
  const normalizedPath = gtPath.startsWith("/") ? gtPath : `/${gtPath}`;
  const cgOnchainPath = `/onchain${normalizedPath}`;

  if (options?.proOnly && tier !== "pro") {
    throw new UpstreamApiError(
      `Endpoint ${cgOnchainPath} requires CoinGecko Analyst/Pro API key`,
      403,
      cgOnchainPath
    );
  }

  if (tier === "pro" || tier === "demo") {
    const url = buildUrl(baseUrl, cgOnchainPath, params);
    try {
      const data = await fetchJsonStrict<T>(url, headers, cgOnchainPath);
      return { data, tier, endpoint: cgOnchainPath };
    } catch (err) {
      // On Demo rate-limit burst, fall back gracefully to public GeckoTerminal v2 for non-pro endpoints
      if (
        tier === "demo" &&
        !options?.proOnly &&
        err instanceof UpstreamApiError &&
        (err.status === 429 || err.status >= 500)
      ) {
        const gtUrl = buildUrl(GT_PUBLIC_BASE, normalizedPath, params);
        const data = await fetchJsonStrict<T>(
          gtUrl,
          { Accept: "application/json;version=20230302" },
          `geckoterminal:${normalizedPath}`
        );
        return { data, tier, endpoint: normalizedPath };
      }
      throw err;
    }
  }

  // Keyless public mode: pace GeckoTerminal v2 politely; on 429 try CG keyless
  // for trending_pools (verified 200 keyless), otherwise apply 2 bounded retries on GT v2.
  const gtUrl = buildUrl(GT_PUBLIC_BASE, normalizedPath, params);
  const gtHeaders = { Accept: "application/json;version=20230302" };
  const supportsCgKeyless = normalizedPath.endsWith("/trending_pools");

  await pacePublicGtRequest(450);
  try {
    const data = await fetchJsonStrict<T>(gtUrl, gtHeaders, normalizedPath);
    return { data, tier: "public", endpoint: cgOnchainPath };
  } catch (firstErr) {
    if (
      firstErr instanceof UpstreamApiError &&
      (firstErr.status === 429 || firstErr.status >= 500)
    ) {
      if (supportsCgKeyless) {
        try {
          const cgUrl = buildUrl(CG_PUBLIC_BASE, cgOnchainPath, params);
          const data = await fetchJsonStrict<T>(cgUrl, {}, cgOnchainPath);
          return { data, tier: "public", endpoint: cgOnchainPath };
        } catch {
          // Fall through to GT retry below
        }
      }

      // Single fast bounded retry against GeckoTerminal public v2
      await sleep(900);
      await pacePublicGtRequest(300);
      const data = await fetchJsonStrict<T>(gtUrl, gtHeaders, normalizedPath);
      return { data, tier: "public", endpoint: cgOnchainPath };
    }
    throw firstErr;
  }
}

// ============================================================================
// Raw JSON:API shape helpers for GeckoTerminal / CoinGecko Onchain responses
// ============================================================================

export interface GtTokenAttributes {
  address?: string;
  name?: string;
  symbol?: string;
  decimals?: number;
  image_url?: string | null;
  image?: { thumb?: string; small?: string; large?: string } | null;
  coingecko_coin_id?: string | null;
  price_usd?: string | null;
  fdv_usd?: string | null;
  market_cap_usd?: string | null;
  total_reserve_in_usd?: string | null;
  volume_usd?: { h24?: string | null } | null;
}

export interface GtTokenInfoAttributes {
  address?: string;
  name?: string;
  symbol?: string;
  decimals?: number;
  image_url?: string | null;
  coingecko_coin_id?: string | null;
  websites?: string[] | null;
  twitter_handle?: string | null;
  telegram_handle?: string | null;
  discord_url?: string | null;
  description?: string | null;
  gt_score?: number | null;
  gt_score_details?: {
    pool?: number | null;
    transaction?: number | null;
    creation?: number | null;
    info?: number | null;
    holders?: number | null;
  } | null;
  gt_verified?: boolean | null;
  categories?: string[] | null;
  gt_category_ids?: string[] | null;
  holders?: {
    count?: number | null;
    distribution_percentage?: {
      top_10?: string | number | null;
      "11_20"?: string | number | null;
      "21_40"?: string | number | null;
      rest?: string | number | null;
    } | null;
    last_updated?: string | null;
  } | null;
  mint_authority?: string | null;
  freeze_authority?: string | null;
  is_honeypot?: string | null;
  is_nsfw?: boolean | null;
  developer_address?: string | null;
  developer_holding_percentage?: string | number | null;
  launchpad_details?: {
    graduation_percentage?: number | null;
    completed?: boolean | null;
    completed_at?: string | null;
    migrated_destination_pool_address?: string | null;
  } | null;
}

export interface GtPoolTxBucket {
  buys?: number;
  sells?: number;
  buyers?: number;
  sellers?: number;
  unique_traders?: number;
}

export interface GtPoolAttributes {
  address?: string;
  name?: string;
  pool_created_at?: string | null;
  base_token_price_usd?: string | null;
  quote_token_price_usd?: string | null;
  fdv_usd?: string | null;
  market_cap_usd?: string | null;
  reserve_in_usd?: string | null;
  volume_usd?: {
    m5?: string | null;
    m15?: string | null;
    m30?: string | null;
    h1?: string | null;
    h6?: string | null;
    h24?: string | null;
  } | null;
  price_change_percentage?: {
    m5?: string | null;
    m15?: string | null;
    m30?: string | null;
    h1?: string | null;
    h6?: string | null;
    h24?: string | null;
  } | null;
  transactions?: {
    m5?: GtPoolTxBucket;
    m15?: GtPoolTxBucket;
    m30?: GtPoolTxBucket;
    h1?: GtPoolTxBucket;
    h6?: GtPoolTxBucket;
    h24?: GtPoolTxBucket;
  } | null;
}

export interface GtResource<A> {
  id: string;
  type: string;
  attributes: A;
  relationships?: {
    base_token?: { data?: { id: string; type: string } | null };
    quote_token?: { data?: { id: string; type: string } | null };
    dex?: { data?: { id: string; type: string } | null };
    top_pools?: { data?: { id: string; type: string }[] };
  };
}

export interface GtJsonApiResponse<A> {
  data: GtResource<A>;
  included?: GtResource<Record<string, unknown>>[];
}

export interface GtJsonApiListResponse<A> {
  data: GtResource<A>[];
  included?: GtResource<Record<string, unknown>>[];
}

export function toNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

function stripNetworkPrefix(id: string | undefined): string {
  if (!id) return "";
  const idx = id.indexOf("_");
  return idx >= 0 ? id.slice(idx + 1) : id;
}

function formatDexLabel(dexId: string | null | undefined): string | null {
  if (!dexId) return null;
  const map: Record<string, string> = {
    "raydium-clmm": "Raydium CLMM",
    raydium: "Raydium",
    orca: "Orca",
    meteora: "Meteora",
    "meteora-dbc": "Meteora DBC",
    pumpswap: "PumpSwap",
    "pump-fun": "Pump.fun",
    zerofi: "ZeroFi",
    fluxbeam: "FluxBeam",
  };
  return map[dexId] ?? dexId.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ============================================================================
// 1. Live Global Fiat Exchange Rates (10 currencies)
// ============================================================================

interface CgExchangeRatesResponse {
  rates?: Record<string, { value?: number }>;
}

export async function getFiatRates(): Promise<FiatRatesResponse> {
  const codes = FIAT_CURRENCIES.map((c) => c.code);
  const vsCsv = codes.join(",");

  const res = await cachedFetch<FiatRatesResponse>(
    "cg:fiat-rates:v1",
    { ttlMs: 180_000, staleMs: 30 * 60_000 },
    async () => {
      try {
        const { data, tier, endpoint } = await fetchCoinGeckoCore<
          Record<string, Record<string, number>>
        >("/simple/price", {
          ids: "usd-coin,solana",
          vs_currencies: vsCsv,
        });

        const usdc = data["usd-coin"] ?? {};
        const sol = data["solana"] ?? {};
        const usdcUsd = usdc.usd && usdc.usd > 0 ? usdc.usd : 1;
        const solUsd = sol.usd && sol.usd > 0 ? sol.usd : null;

        const rates = {} as Record<FiatCurrency, number>;
        const solPrices: Partial<Record<FiatCurrency, number>> = {};

        for (const code of codes) {
          if (code === "usd") {
            rates.usd = 1;
          } else if (typeof usdc[code] === "number" && usdc[code] > 0) {
            rates[code] = Number((usdc[code] / usdcUsd).toFixed(6));
          } else if (
            solUsd &&
            typeof sol[code] === "number" &&
            sol[code] > 0
          ) {
            rates[code] = Number((sol[code] / solUsd).toFixed(6));
          }
          if (typeof sol[code] === "number" && sol[code] > 0) {
            solPrices[code] = sol[code];
          }
        }

        if (Object.keys(rates).length === codes.length) {
          return {
            base: "usd",
            rates,
            solPrices,
            updatedAt: new Date().toISOString(),
            tier,
            sourceEndpoint: endpoint,
          };
        }
      } catch {
        // Fall through to CoinGecko /exchange_rates live cross-rates
      }

      const { data: fxData, tier, endpoint } =
        await fetchCoinGeckoCore<CgExchangeRatesResponse>("/exchange_rates");
      const fx = fxData.rates ?? {};
      const btcUsd = fx.usd?.value;
      if (!btcUsd || btcUsd <= 0) {
        throw new UpstreamApiError(
          "CoinGecko /exchange_rates did not include USD reference rate",
          502,
          endpoint
        );
      }

      const rates = {} as Record<FiatCurrency, number>;
      for (const code of codes) {
        if (code === "usd") {
          rates.usd = 1;
        } else {
          const val = fx[code]?.value;
          if (typeof val === "number" && val > 0) {
            rates[code] = Number((val / btcUsd).toFixed(6));
          }
        }
      }

      if (Object.keys(rates).length < codes.length) {
        throw new UpstreamApiError(
          "CoinGecko /exchange_rates returned incomplete currency set",
          502,
          endpoint
        );
      }

      return {
        base: "usd",
        rates,
        updatedAt: new Date().toISOString(),
        tier,
        sourceEndpoint: endpoint,
      };
    }
  );

  return res.data;
}

// ============================================================================
// 2. Curated Gift Shelf (18 live-verified mints in 1 batched multi call + RWAs)
// ============================================================================

interface RwaMarketRow {
  id: string;
  symbol: string;
  name: string;
  asset_type?: string;
  tokenized_market_data?: {
    current_price?: number | null;
  } | null;
}

async function getRwaUnderlyingPrices(): Promise<Map<string, number>> {
  try {
    const cached = await cachedFetch<Record<string, number>>(
      "cg:rwa-markets-prices:v1",
      { ttlMs: 300_000, staleMs: 60 * 60_000 },
      async () => {
        const { data } = await fetchCoinGeckoCore<RwaMarketRow[]>("/rwas/markets", {
          per_page: 50,
          page: 1,
        });
        const map: Record<string, number> = {};
        if (Array.isArray(data)) {
          for (const row of data) {
            const p = row.tokenized_market_data?.current_price;
            if (row.id && typeof p === "number" && p > 0) {
              map[row.id] = p;
            }
          }
        }
        return map;
      }
    );
    return new Map(Object.entries(cached.data));
  } catch {
    return new Map();
  }
}

interface CgMarketCoinRow {
  id: string;
  symbol: string;
  name: string;
  image?: string;
  current_price?: number | null;
  market_cap?: number | null;
  fully_diluted_valuation?: number | null;
  total_volume?: number | null;
  price_change_percentage_24h?: number | null;
}

export async function getCuratedGiftAssets(): Promise<DiscoveryAssetsResponse> {
  const tier = getCoinGeckoTier();
  const ttlMs = tier === "public" ? 120_000 : 60_000;
  const cached = await cachedFetch<DiscoveryAssetsResponse>(
    "cg:curated-gifts:v1",
    { ttlMs, staleMs: 30 * 60_000 },
    async () => {
      const mintsCsv = CURATED_GIFTS.map((g) => g.mint).join(",");
      const rwaPricesPromise = getRwaUnderlyingPrices();

      const hydrateViaMarkets = async (): Promise<DiscoveryAssetsResponse> => {
        const idsCsv = CURATED_GIFTS.map((g) => g.coingeckoId).join(",");
        const [marketsRes, rwaPrices] = await Promise.all([
          fetchCoinGeckoCore<CgMarketCoinRow[]>("/coins/markets", {
            vs_currency: "usd",
            ids: idsCsv,
            per_page: 50,
            page: 1,
          }),
          rwaPricesPromise,
        ]);

        const byId = new Map<string, CgMarketCoinRow>();
        if (Array.isArray(marketsRes.data)) {
          for (const row of marketsRes.data) {
            if (row.id) byId.set(row.id, row);
          }
        }

        const assets: GiftAsset[] = CURATED_GIFTS.map((def: CuratedGiftDefinition) => {
          const row = byId.get(def.coingeckoId);
          const rwaUnderlying = def.rwaId ? (rwaPrices.get(def.rwaId) ?? null) : null;
          return {
            mint: def.mint,
            symbol: def.symbol,
            name: def.name,
            decimals: def.decimals,
            logoUrl: row?.image || def.logoUrl,
            priceUsd: row?.current_price ?? null,
            priceChange24h: row?.price_change_percentage_24h ?? null,
            marketCapUsd: row?.market_cap ?? null,
            fdvUsd: row?.fully_diluted_valuation ?? null,
            liquidityUsd: null,
            volume24hUsd: row?.total_volume ?? null,
            poolAddress: def.primaryPoolAddress,
            dexName: formatDexLabel(def.primaryDex),
            category: def.category,
            coingeckoId: def.coingeckoId,
            isRwa: def.isRwa,
            rwaUnderlyingPriceUsd: rwaUnderlying,
            rwaId: def.rwaId ?? null,
            shortStory: def.shortStory,
          };
        });

        const endpoints = [marketsRes.endpoint];
        if (rwaPrices.size > 0) endpoints.push("/rwas/markets");

        return {
          assets,
          meta: {
            tier: marketsRes.tier,
            fetchedAt: new Date().toISOString(),
            cached: false,
            sourceEndpoints: endpoints,
          },
        };
      };

      // In keyless public mode, prefer CoinGecko core /coins/markets first (<1s, preserves
      // scarce keyless GeckoTerminal IP quota for live /evaluate & /new_pools calls).
      if (tier === "public") {
        try {
          return await hydrateViaMarkets();
        } catch {
          // Fall through to GeckoTerminal multi-token endpoint if CG core is busy
        }
      }

      try {
        const [multiRes, rwaPrices] = await Promise.all([
          fetchOnchain<GtJsonApiListResponse<GtTokenAttributes>>(
            `/networks/solana/tokens/multi/${mintsCsv}`,
            { include: "top_pools" }
          ),
          rwaPricesPromise,
        ]);

        const poolsById = new Map<string, GtResource<GtPoolAttributes>>();
        for (const inc of multiRes.data.included ?? []) {
          if (inc.type === "pool") {
            poolsById.set(inc.id, inc as unknown as GtResource<GtPoolAttributes>);
          }
        }

        const tokenByMint = new Map<string, GtResource<GtTokenAttributes>>();
        for (const row of multiRes.data.data ?? []) {
          const mint = row.attributes.address ?? stripNetworkPrefix(row.id);
          if (mint) tokenByMint.set(mint, row);
        }

        const assets: GiftAsset[] = CURATED_GIFTS.map((def: CuratedGiftDefinition) => {
          const live = tokenByMint.get(def.mint);
          const attr = live?.attributes;
          const topPoolId = live?.relationships?.top_pools?.data?.[0]?.id;
          const topPool = topPoolId ? poolsById.get(topPoolId) : undefined;
          const topPoolAttr = topPool?.attributes;
          const priceChange24h = toNum(topPoolAttr?.price_change_percentage?.h24);

          const dexId = topPool?.relationships?.dex?.data?.id ?? def.primaryDex;
          const rwaUnderlying = def.rwaId ? (rwaPrices.get(def.rwaId) ?? null) : null;

          return {
            mint: def.mint,
            symbol: def.symbol,
            name: def.name,
            decimals: attr?.decimals ?? def.decimals,
            logoUrl: attr?.image_url || def.logoUrl,
            priceUsd: toNum(attr?.price_usd),
            priceChange24h,
            marketCapUsd: toNum(attr?.market_cap_usd),
            fdvUsd: toNum(attr?.fdv_usd),
            liquidityUsd:
              toNum(topPoolAttr?.reserve_in_usd) ?? toNum(attr?.total_reserve_in_usd),
            volume24hUsd:
              toNum(attr?.volume_usd?.h24) ?? toNum(topPoolAttr?.volume_usd?.h24),
            poolAddress: topPoolAttr?.address ?? def.primaryPoolAddress,
            dexName: formatDexLabel(dexId),
            category: def.category,
            coingeckoId: def.coingeckoId,
            isRwa: def.isRwa,
            rwaUnderlyingPriceUsd: rwaUnderlying,
            rwaId: def.rwaId ?? null,
            shortStory: def.shortStory,
          };
        });

        const endpoints = [multiRes.endpoint];
        if (rwaPrices.size > 0) endpoints.push("/rwas/markets");

        return {
          assets,
          meta: {
            tier: multiRes.tier,
            fetchedAt: new Date().toISOString(),
            cached: false,
            sourceEndpoints: endpoints,
          },
        };
      } catch {
        return hydrateViaMarkets();
      }
    }
  );

  return {
    assets: cached.data.assets,
    meta: {
      ...cached.data.meta,
      cached: cached.cached,
    },
  };
}

// ============================================================================
// 3. Discovery Feeds (Trending, New Pools, Risky Sample, Pro Megafilter)
// ============================================================================

function mapPoolResourcesToAssets(
  pools: GtResource<GtPoolAttributes>[],
  included: GtResource<Record<string, unknown>>[] | undefined,
  defaultCategory: GiftAssetCategory
): GiftAsset[] {
  const tokensById = new Map<string, GtTokenAttributes>();
  const dexNamesById = new Map<string, string>();

  for (const inc of included ?? []) {
    if (inc.type === "token") {
      tokensById.set(inc.id, inc.attributes as unknown as GtTokenAttributes);
    } else if (inc.type === "dex") {
      const name = (inc.attributes as { name?: string }).name;
      if (name) dexNamesById.set(inc.id, name);
    }
  }

  const seenMints = new Set<string>();
  const assets: GiftAsset[] = [];

  for (const pool of pools) {
    const attr = pool.attributes;
    const baseTokenId = pool.relationships?.base_token?.data?.id;
    const mint = stripNetworkPrefix(baseTokenId);
    if (!mint || seenMints.has(mint)) continue;

    // Avoid surfacing wSOL as a "new meme pool" base if pair is inverted
    if (defaultCategory === "new-pool" && mint === SOL_MINT) continue;

    seenMints.add(mint);
    const tokAttr = baseTokenId ? tokensById.get(baseTokenId) : undefined;
    const curated = CURATED_GIFTS_BY_MINT.get(mint);
    const dexId = pool.relationships?.dex?.data?.id ?? null;

    const poolBaseName = (attr.name ?? "").split("/")[0]?.trim() || "Unknown";
    const symbol = curated?.symbol ?? tokAttr?.symbol ?? poolBaseName;
    const name = curated?.name ?? tokAttr?.name ?? symbol;
    const priceUsd = toNum(attr.base_token_price_usd);

    assets.push({
      mint,
      symbol,
      name,
      decimals: tokAttr?.decimals ?? curated?.decimals ?? 6,
      logoUrl:
        (tokAttr?.image_url && tokAttr.image_url !== "missing.png"
          ? tokAttr.image_url
          : null) ??
        curated?.logoUrl ??
        null,
      priceUsd,
      priceChange24h: toNum(attr.price_change_percentage?.h24),
      marketCapUsd: toNum(attr.market_cap_usd),
      fdvUsd: toNum(attr.fdv_usd),
      liquidityUsd: toNum(attr.reserve_in_usd),
      volume24hUsd: toNum(attr.volume_usd?.h24),
      poolAddress: attr.address ?? stripNetworkPrefix(pool.id),
      dexName:
        (dexId ? dexNamesById.get(dexId) : null) ??
        formatDexLabel(dexId),
      category: curated?.category ?? defaultCategory,
      coingeckoId: tokAttr?.coingecko_coin_id ?? curated?.coingeckoId ?? null,
      isRwa: curated?.isRwa ?? false,
      rwaId: curated?.rwaId ?? null,
      shortStory: curated?.shortStory,
    });
  }

  return assets;
}

export type DiscoverMode = "trending" | "new-pools" | "risky-sample" | "megafilter";

export async function getDiscoverAssets(
  mode: DiscoverMode
): Promise<DiscoveryAssetsResponse> {
  if (mode === "risky-sample") {
    // Prefer fresh live new_pools; if keyless GT is throttled, fall back to lowest-liquidity non-curated pool from live trending_pools
    let feed: DiscoveryAssetsResponse;
    try {
      feed = await getDiscoverAssets("new-pools");
    } catch {
      feed = await getDiscoverAssets("trending");
    }
    const risky = [...feed.assets]
      .filter((a) => a.priceUsd !== null && a.priceUsd > 0 && !CURATED_GIFTS_BY_MINT.has(a.mint))
      .sort((a, b) => (a.liquidityUsd ?? 0) - (b.liquidityUsd ?? 0))
      .slice(0, 12);

    return {
      assets: risky.length > 0 ? risky : feed.assets.slice(0, 12),
      meta: feed.meta,
    };
  }

  const tier = getCoinGeckoTier();

  if (mode === "megafilter" && tier === "pro") {
    const cached = await cachedFetch<DiscoveryAssetsResponse>(
      "cg:discover:megafilter:v1",
      { ttlMs: 60_000, staleMs: 15 * 60_000 },
      async () => {
        const res = await fetchOnchain<GtJsonApiListResponse<GtPoolAttributes>>(
          "/pools/megafilter",
          {
            networks: "solana",
            checks: "good_gt_score,has_social",
            reserve_in_usd_min: 50000,
            h24_volume_usd_min: 25000,
            sort: "h24_volume_usd_desc",
            include: "base_token,quote_token,dex",
            page: 1,
          },
          { proOnly: true }
        );
        return {
          assets: mapPoolResourcesToAssets(
            res.data.data ?? [],
            res.data.included,
            "trending"
          ),
          meta: {
            tier: res.tier,
            fetchedAt: new Date().toISOString(),
            cached: false,
            sourceEndpoints: [res.endpoint],
          },
        };
      }
    );
    return {
      assets: cached.data.assets,
      meta: { ...cached.data.meta, cached: cached.cached },
    };
  }

  // Fallback for megafilter when keyless/demo: vetted subset of live trending pools
  if (mode === "megafilter") {
    const trending = await getDiscoverAssets("trending");
    const filtered = trending.assets.filter(
      (a) => (a.liquidityUsd ?? 0) >= 50_000 && a.priceUsd !== null
    );
    return {
      assets: filtered.length > 0 ? filtered : trending.assets,
      meta: trending.meta,
    };
  }

  const path =
    mode === "new-pools"
      ? "/networks/solana/new_pools"
      : "/networks/solana/trending_pools";
  const category: GiftAssetCategory =
    mode === "new-pools" ? "new-pool" : "trending";

  const cached = await cachedFetch<DiscoveryAssetsResponse>(
    `cg:discover:${mode}:v1`,
    { ttlMs: 45_000, staleMs: 15 * 60_000 },
    async () => {
      const res = await fetchOnchain<GtJsonApiListResponse<GtPoolAttributes>>(
        path,
        {
          page: 1,
          include: "base_token,quote_token,dex",
        }
      );

      return {
        assets: mapPoolResourcesToAssets(
          res.data.data ?? [],
          res.data.included,
          category
        ),
        meta: {
          tier: res.tier,
          fetchedAt: new Date().toISOString(),
          cached: false,
          sourceEndpoints: [res.endpoint],
        },
      };
    }
  );

  return {
    assets: cached.data.assets,
    meta: { ...cached.data.meta, cached: cached.cached },
  };
}

// ============================================================================
// 4. Search Any of Solana's 51M+ Tokens (Curated + Mint Lookup + Pool Search)
// ============================================================================

const SOLANA_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidSolanaAddress(value: string): boolean {
  return SOLANA_MINT_RE.test(value.trim());
}

export async function searchSolanaAssets(
  rawQuery: string
): Promise<DiscoveryAssetsResponse> {
  const q = rawQuery.trim();
  if (!q) {
    return getCuratedGiftAssets();
  }

  const cacheKey = `cg:search:${q.toLowerCase()}:v1`;
  const cached = await cachedFetch<DiscoveryAssetsResponse>(
    cacheKey,
    { ttlMs: 45_000, staleMs: 10 * 60_000 },
    async () => {
      const qLower = q.toLowerCase();
      const sourceEndpoints: string[] = [];
      let tier = getCoinGeckoTier();

      // 1. Direct Solana mint address lookup (handles any long-tail mint cleanly)
      if (isValidSolanaAddress(q)) {
        try {
          const tokRes = await getTokenWithTopPoolsRaw(q);
          tier = tokRes.tier;
          sourceEndpoints.push(tokRes.endpoint);
          const asset = mapSingleTokenToGiftAsset(
            tokRes.data.data,
            tokRes.data.included
          );
          if (asset) {
            return {
              assets: [asset],
              meta: {
                tier,
                fetchedAt: new Date().toISOString(),
                cached: false,
                sourceEndpoints,
              },
            };
          }
        } catch {
          // Fall through to pool search if mint lookup didn't resolve directly
        }
      }

      // 2. Live pool search on Solana
      let poolAssets: GiftAsset[] = [];
      try {
        const searchRes = await fetchOnchain<GtJsonApiListResponse<GtPoolAttributes>>(
          "/search/pools",
          {
            query: q,
            network: "solana",
            page: 1,
            include: "base_token,quote_token,dex",
          }
        );
        tier = searchRes.tier;
        sourceEndpoints.push(searchRes.endpoint);
        poolAssets = mapPoolResourcesToAssets(
          searchRes.data.data ?? [],
          searchRes.data.included,
          "custom"
        );
      } catch {
        // Keep curated matches even if search endpoint throttles
      }

      // 3. Merge curated hits first (hydrated from cached curated shelf if matching)
      const curatedHits = CURATED_GIFTS.filter(
        (g) =>
          g.symbol.toLowerCase().includes(qLower) ||
          g.name.toLowerCase().includes(qLower) ||
          g.mint.toLowerCase() === qLower
      );

      let hydratedCurated: GiftAsset[] = [];
      if (curatedHits.length > 0) {
        try {
          const shelf = await getCuratedGiftAssets();
          const hitMints = new Set(curatedHits.map((c) => c.mint));
          hydratedCurated = shelf.assets.filter((a) => hitMints.has(a.mint));
          for (const ep of shelf.meta.sourceEndpoints) {
            if (!sourceEndpoints.includes(ep)) sourceEndpoints.push(ep);
          }
        } catch {
          // Ignore if shelf fails
        }
      }

      const byMint = new Map<string, GiftAsset>();
      for (const a of hydratedCurated) byMint.set(a.mint, a);
      for (const a of poolAssets) {
        if (!byMint.has(a.mint)) byMint.set(a.mint, a);
      }

      const merged = Array.from(byMint.values())
        .sort((a, b) => {
          const aCur = CURATED_GIFTS_BY_MINT.has(a.mint) ? 1 : 0;
          const bCur = CURATED_GIFTS_BY_MINT.has(b.mint) ? 1 : 0;
          if (aCur !== bCur) return bCur - aCur;
          return (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0);
        })
        .slice(0, 20);

      return {
        assets: merged,
        meta: {
          tier,
          fetchedAt: new Date().toISOString(),
          cached: false,
          sourceEndpoints:
            sourceEndpoints.length > 0
              ? sourceEndpoints
              : ["/onchain/search/pools"],
        },
      };
    }
  );

  return {
    assets: cached.data.assets,
    meta: { ...cached.data.meta, cached: cached.cached },
  };
}

// ============================================================================
// 5. Detailed Token Info, Pools, History & Pro Extras (for Gift-Safe Evaluation)
// ============================================================================

export async function getTokenInfoRaw(mint: string): Promise<{
  data: GtJsonApiResponse<GtTokenInfoAttributes>;
  tier: ApiTier;
  endpoint: string;
}> {
  const cached = await cachedFetch(
    `cg:token-info:${mint}:v1`,
    { ttlMs: 90_000, staleMs: 20 * 60_000 },
    () =>
      fetchOnchain<GtJsonApiResponse<GtTokenInfoAttributes>>(
        `/networks/solana/tokens/${mint}/info`
      )
  );
  return cached.data;
}

export async function getTokenWithTopPoolsRaw(mint: string): Promise<{
  data: GtJsonApiResponse<GtTokenAttributes>;
  tier: ApiTier;
  endpoint: string;
}> {
  const cached = await cachedFetch(
    `cg:token-pools:${mint}:v1`,
    { ttlMs: 60_000, staleMs: 15 * 60_000 },
    () =>
      fetchOnchain<GtJsonApiResponse<GtTokenAttributes>>(
        `/networks/solana/tokens/${mint}`,
        { include: "top_pools" }
      )
  );
  return cached.data;
}

export function mapSingleTokenToGiftAsset(
  tokenRes: GtResource<GtTokenAttributes>,
  included?: GtResource<Record<string, unknown>>[],
  infoAttr?: GtTokenInfoAttributes | null
): GiftAsset | null {
  const attr = tokenRes.attributes;
  const mint = attr.address ?? stripNetworkPrefix(tokenRes.id);
  if (!mint) return null;

  const curated = CURATED_GIFTS_BY_MINT.get(mint);
  const poolsById = new Map<string, GtResource<GtPoolAttributes>>();
  for (const inc of included ?? []) {
    if (inc.type === "pool") {
      poolsById.set(inc.id, inc as unknown as GtResource<GtPoolAttributes>);
    }
  }

  const topPoolRef = tokenRes.relationships?.top_pools?.data?.[0]?.id;
  const topPool = topPoolRef ? poolsById.get(topPoolRef) : undefined;
  const topPoolAttr = topPool?.attributes;
  const dexId = topPool?.relationships?.dex?.data?.id ?? curated?.primaryDex ?? null;

  const categories = infoAttr?.gt_category_ids ?? [];
  const coingeckoId =
    curated?.coingeckoId ??
    infoAttr?.coingecko_coin_id ??
    attr.coingecko_coin_id ??
    null;

  const isRwa =
    curated?.isRwa ??
    Boolean(
      categories.some((c) => c.includes("rwa") || c.includes("stock") || c.includes("gold")) ||
        (coingeckoId && (coingeckoId.includes("xstock") || coingeckoId.includes("gold")))
    );

  const rawLogo = infoAttr?.image_url || attr.image_url;
  const logoUrl =
    (rawLogo && rawLogo !== "missing.png" ? rawLogo : null) ??
    curated?.logoUrl ??
    null;

  return {
    mint,
    symbol: curated?.symbol ?? attr.symbol ?? infoAttr?.symbol ?? "TOKEN",
    name: curated?.name ?? attr.name ?? infoAttr?.name ?? "Solana Token",
    decimals: attr.decimals ?? infoAttr?.decimals ?? curated?.decimals ?? 6,
    logoUrl,
    priceUsd: toNum(attr.price_usd) ?? toNum(topPoolAttr?.base_token_price_usd),
    priceChange24h: toNum(topPoolAttr?.price_change_percentage?.h24),
    marketCapUsd: toNum(attr.market_cap_usd) ?? toNum(topPoolAttr?.market_cap_usd),
    fdvUsd: toNum(attr.fdv_usd) ?? toNum(topPoolAttr?.fdv_usd),
    liquidityUsd:
      toNum(topPoolAttr?.reserve_in_usd) ?? toNum(attr.total_reserve_in_usd),
    volume24hUsd:
      toNum(attr.volume_usd?.h24) ?? toNum(topPoolAttr?.volume_usd?.h24),
    poolAddress:
      topPoolAttr?.address ?? curated?.primaryPoolAddress ?? null,
    dexName: formatDexLabel(dexId),
    category: curated?.category ?? "custom",
    coingeckoId,
    isRwa,
    rwaId: curated?.rwaId ?? null,
    shortStory: curated?.shortStory,
  };
}

interface GtOhlcvResponse {
  data?: {
    attributes?: {
      ohlcv_list?: [number, number, number, number, number, number][];
    };
  };
}

interface CgMarketChartResponse {
  prices?: [number, number][];
}

function formatMoneySimple(val: number): string {
  if (val >= 1000) {
    return `$${val.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  }
  return `$${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function downsampleSparkline(
  points: { ts: number; price: number }[],
  maxPoints = 42
): { ts: number; price: number }[] {
  if (points.length <= maxPoints) return points;
  const out: { ts: number; price: number }[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

function buildStoryFromPoints(
  points: { ts: number; price: number }[],
  giftAmountUsd: number,
  symbol: string,
  sourceEndpoint: string
): HistoricalStory | null {
  const valid = points
    .filter((p) => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.ts - b.ts);
  if (valid.length < 2) return null;

  const first = valid[0];
  const last = valid[valid.length - 1];
  const spanMs = Math.max(1, last.ts - first.ts);
  const days = Math.max(1, Math.round(spanMs / (24 * 60 * 60 * 1000)));
  const changePct = ((last.price - first.price) / first.price) * 100;
  const pastValueTodayUsd = giftAmountUsd * (last.price / first.price);

  const periodLabel =
    days >= 150
      ? `${Math.round(days / 30)} months ago`
      : days >= 45
        ? `${Math.round(days / 30)} months ago`
        : days >= 2
          ? `${days} days ago`
          : "24 hours ago";

  const headline = `${periodLabel}, a ${formatMoneySimple(giftAmountUsd)} gift of ${symbol} would be worth ${formatMoneySimple(pastValueTodayUsd)} today.`;

  return {
    days,
    startPriceUsd: first.price,
    endPriceUsd: last.price,
    changePct: Number(changePct.toFixed(2)),
    giftAmountUsd,
    pastValueTodayUsd: Number(pastValueTodayUsd.toFixed(2)),
    headline,
    sparkline: downsampleSparkline(valid, 42),
    sourceEndpoint,
  };
}

/**
 * Builds a live HistoricalStory sparkline from CoinGecko /coins/{id}/market_chart
 * (for CoinGecko-listed coins) or GeckoTerminal pool daily/hourly OHLCV candles
 * (for long-tail & freshly launched Solana pools).
 */
export async function getHistoricalStory(params: {
  mint: string;
  symbol: string;
  poolAddress: string | null;
  coingeckoId: string | null;
  giftAmountUsd: number;
  days?: number;
}): Promise<HistoricalStory | null> {
  const targetDays = params.days ?? 180;
  const amount = Math.max(1, params.giftAmountUsd);
  const preferCoinGeckoChart = Boolean(params.coingeckoId);

  const tryCoinGeckoChart = async (): Promise<HistoricalStory | null> => {
    if (!params.coingeckoId) return null;
    try {
      const chartRes = await cachedFetch(
        `cg:market-chart:${params.coingeckoId}:${targetDays}:v1`,
        { ttlMs: 600_000, staleMs: 60 * 60_000 },
        () =>
          fetchCoinGeckoCore<CgMarketChartResponse>(
            `/coins/${encodeURIComponent(params.coingeckoId!)}/market_chart`,
            { vs_currency: "usd", days: targetDays, interval: "daily" }
          )
      );
      const prices = chartRes.data.data.prices ?? [];
      if (prices.length >= 2) {
        const pts = prices.map(([ts, price]) => ({ ts, price }));
        return buildStoryFromPoints(
          pts,
          amount,
          params.symbol,
          chartRes.data.endpoint
        );
      }
    } catch {
      return null;
    }
    return null;
  };

  const tryPoolOhlcv = async (): Promise<HistoricalStory | null> => {
    if (!params.poolAddress) return null;
    try {
      const ohlcvRes = await cachedFetch(
        `cg:ohlcv:day:${params.poolAddress}:${targetDays}:v1`,
        { ttlMs: 600_000, staleMs: 60 * 60_000 },
        () =>
          fetchOnchain<GtOhlcvResponse>(
            `/networks/solana/pools/${params.poolAddress}/ohlcv/day`,
            { aggregate: 1, limit: Math.min(targetDays, 180) }
          )
      );

      const list = ohlcvRes.data.data.data?.attributes?.ohlcv_list ?? [];
      if (list.length >= 3) {
        const pts = list.map((row) => ({
          ts: row[0] * 1000,
          price: row[4],
        }));
        const story = buildStoryFromPoints(
          pts,
          amount,
          params.symbol,
          ohlcvRes.data.endpoint
        );
        if (story) return story;
      }

      const hourRes = await cachedFetch(
        `cg:ohlcv:hour:${params.poolAddress}:v1`,
        { ttlMs: 180_000, staleMs: 30 * 60_000 },
        () =>
          fetchOnchain<GtOhlcvResponse>(
            `/networks/solana/pools/${params.poolAddress}/ohlcv/hour`,
            { aggregate: 1, limit: 48 }
          )
      );
      const hourList = hourRes.data.data.data?.attributes?.ohlcv_list ?? [];
      if (hourList.length >= 2) {
        const pts = hourList.map((row) => ({
          ts: row[0] * 1000,
          price: row[4],
        }));
        const story = buildStoryFromPoints(
          pts,
          amount,
          params.symbol,
          hourRes.data.endpoint
        );
        if (story) return story;
      }
    } catch {
      return null;
    }
    return null;
  };

  // For CoinGecko-listed coins, use /coins/{id}/market_chart first so it uses the CG core rate-limit
  // bucket instead of competing with keyless GeckoTerminal onchain requests.
  if (preferCoinGeckoChart) {
    const cgStory = await tryCoinGeckoChart();
    if (cgStory) return cgStory;
    return tryPoolOhlcv();
  }

  return tryPoolOhlcv();
}

// ============================================================================
// 6. Analyst+ Pro Extras (Auto-Unlocked when COINGECKO_PRO_API_KEY is present)
// ============================================================================

interface ProTopHoldersResponse {
  data?: {
    attributes?: {
      holders?: Array<{
        rank?: number;
        address?: string;
        label?: string | null;
        percentage?: string | number;
        amount?: string | null;
      }>;
    };
  };
}

interface ProHoldersChartResponse {
  data?: {
    attributes?: {
      token_holders_list?: [string | number, number][];
    };
  };
}

export async function getProHolderExtras(mint: string): Promise<{
  topHolders?: TopHolderEntry[];
  holdersTrend?: HoldersTrendPoint[];
  endpoints: string[];
} | null> {
  if (getCoinGeckoTier() !== "pro") return null;

  const endpoints: string[] = [];
  let topHolders: TopHolderEntry[] | undefined;
  let holdersTrend: HoldersTrendPoint[] | undefined;

  const [holdersRes, chartRes] = await Promise.allSettled([
    cachedFetch(
      `cg:pro:top-holders:${mint}:v1`,
      { ttlMs: 180_000, staleMs: 30 * 60_000 },
      () =>
        fetchOnchain<ProTopHoldersResponse>(
          `/networks/solana/tokens/${mint}/top_holders`,
          { holders: 10 },
          { proOnly: true }
        )
    ),
    cachedFetch(
      `cg:pro:holders-chart:${mint}:v1`,
      { ttlMs: 300_000, staleMs: 30 * 60_000 },
      () =>
        fetchOnchain<ProHoldersChartResponse>(
          `/networks/solana/tokens/${mint}/holders_chart`,
          { days: 30 },
          { proOnly: true }
        )
    ),
  ]);

  if (holdersRes.status === "fulfilled") {
    endpoints.push(holdersRes.value.data.endpoint);
    const raw = holdersRes.value.data.data.data?.attributes?.holders ?? [];
    if (raw.length > 0) {
      topHolders = raw.slice(0, 10).map((h, idx) => ({
        rank: h.rank ?? idx + 1,
        address: h.address ?? "",
        label: h.label ?? null,
        percentage: toNum(h.percentage) ?? 0,
        balance: h.amount ?? null,
      }));
    }
  }

  if (chartRes.status === "fulfilled") {
    endpoints.push(chartRes.value.data.endpoint);
    const raw = chartRes.value.data.data.data?.attributes?.token_holders_list ?? [];
    if (raw.length > 0) {
      holdersTrend = raw
        .map(([ts, holders]) => ({
          ts: typeof ts === "number" ? ts * 1000 : Date.parse(String(ts)),
          holders: Number(holders),
        }))
        .filter((p) => Number.isFinite(p.ts) && Number.isFinite(p.holders));
    }
  }

  if (!topHolders && !holdersTrend) return null;
  return { topHolders, holdersTrend, endpoints };
}
