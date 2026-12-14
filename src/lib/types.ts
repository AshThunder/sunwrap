/**
 * Authoritative shared TypeScript contract for Sunwrap.
 * Imported across API route handlers, Solana/Jupiter integrations, and UI components.
 */

export type ApiTier = "pro" | "demo" | "public";

export type FiatCurrency =
  | "usd"
  | "eur"
  | "gbp"
  | "sgd"
  | "myr"
  | "jpy"
  | "ngn"
  | "brl"
  | "aud"
  | "cad";

export interface FiatCurrencyMeta {
  code: FiatCurrency;
  symbol: string;
  name: string;
  locale: string;
  decimals: number;
}

export const FIAT_CURRENCIES: readonly FiatCurrencyMeta[] = [
  { code: "usd", symbol: "$", name: "US Dollar", locale: "en-US", decimals: 2 },
  { code: "eur", symbol: "€", name: "Euro", locale: "de-DE", decimals: 2 },
  { code: "gbp", symbol: "£", name: "British Pound", locale: "en-GB", decimals: 2 },
  { code: "sgd", symbol: "S$", name: "Singapore Dollar", locale: "en-SG", decimals: 2 },
  { code: "myr", symbol: "RM", name: "Malaysian Ringgit", locale: "ms-MY", decimals: 2 },
  { code: "jpy", symbol: "¥", name: "Japanese Yen", locale: "ja-JP", decimals: 0 },
  { code: "ngn", symbol: "₦", name: "Nigerian Naira", locale: "en-NG", decimals: 0 },
  { code: "brl", symbol: "R$", name: "Brazilian Real", locale: "pt-BR", decimals: 2 },
  { code: "aud", symbol: "A$", name: "Australian Dollar", locale: "en-AU", decimals: 2 },
  { code: "cad", symbol: "C$", name: "Canadian Dollar", locale: "en-CA", decimals: 2 },
] as const;

export interface FiatRatesResponse {
  base: "usd";
  /** Units of each fiat currency per 1 USD (derived from CoinGecko live BTC/SOL/USDC reference prices). */
  rates: Record<FiatCurrency, number>;
  /** Direct SOL price in each supported fiat currency from CoinGecko /simple/price. */
  solPrices?: Partial<Record<FiatCurrency, number>>;
  updatedAt: string;
  tier: ApiTier;
  sourceEndpoint: string;
}

export type EnvelopeOccasion =
  | "holiday"
  | "birthday"
  | "thank-you"
  | "lucky"
  | "milestone";

export type SealVerdict = "gift-safe" | "caution" | "hold";

/** Mandatory KIT.md Rule #6 disclosure for custom derived safety verdicts. */
export const SUNWRAP_RUBRIC_DISCLAIMER =
  "The Gift-Safe Seal is computed by Sunwrap's transparent client/server rubric using live CoinGecko, GeckoTerminal, and Jupiter metrics. It is not an official CoinGecko rating, endorsement, or financial advice.";

export interface CoinGeckoEvidenceItem {
  label: string;
  plainEnglish: string;
  rawValue: string;
  endpoint: string;
  fieldPath: string;
  source: "coingecko" | "geckoterminal" | "jupiter";
  externalUrl?: string;
}

export interface FriendlyCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail" | "info";
  plainEnglish: string;
  detail?: string;
}

export interface GtScoreDetails {
  pool: number | null;
  transaction: number | null;
  creation: number | null;
  info: number | null;
  holders: number | null;
}

export interface HolderDistribution {
  top10: number;
  top11to20: number | null;
  top21to40: number | null;
  rest: number | null;
}

export interface TopHolderEntry {
  rank: number;
  address: string;
  label?: string | null;
  percentage: number;
  balance?: string | null;
}

export interface HoldersTrendPoint {
  ts: number;
  holders: number;
}

export interface GiftSafeSeal {
  verdict: SealVerdict;
  headline: string;
  summary: string;
  friendlyChecks: FriendlyCheck[];
  gtScore: number | null;
  gtScoreDetails: GtScoreDetails | null;
  holderCount: number | null;
  top10Percent: number | null;
  holderDistribution?: HolderDistribution | null;
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  devHoldingPercent: number | null;
  poolLiquidityUsd: number | null;
  poolAgeDays: number | null;
  volume24hUsd: number | null;
  uniqueTraders24h: number | null;
  launchpadGraduated: boolean | null;
  cashoutEfficiencyPct: number | null;
  realCashoutUsd: number | null;
  isCustomRubric: true;
  rubricDisclaimer: string;
  evidence: CoinGeckoEvidenceItem[];
  proExtras?: {
    topHolders?: TopHolderEntry[];
    holdersTrend?: HoldersTrendPoint[];
    topTradersCount?: number;
  };
}

export type CuratedGiftCategory =
  | "rwa-gold"
  | "rwa-stock"
  | "solana-staple"
  | "community";

export type GiftAssetCategory =
  | CuratedGiftCategory
  | "trending"
  | "new-pool"
  | "custom";

export interface GiftAsset {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  logoUrl: string | null;
  priceUsd: number | null;
  priceChange24h: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd?: number | null;
  poolAddress: string | null;
  dexName: string | null;
  category: GiftAssetCategory;
  coingeckoId: string | null;
  isRwa: boolean;
  rwaUnderlyingPriceUsd?: number | null;
  rwaId?: string | null;
  shortStory?: string;
}

export interface HistoricalStory {
  days: number;
  startPriceUsd: number;
  endPriceUsd: number;
  changePct: number;
  giftAmountUsd: number;
  pastValueTodayUsd: number;
  headline: string;
  sparkline: { ts: number; price: number }[];
  sourceEndpoint: string;
}

export type GiftEnvelopeMode = "magic-claim" | "preview" | "solana-pay";

export interface GiftEnvelopeData {
  id: string;
  occasion: EnvelopeOccasion;
  toName: string;
  fromName: string;
  message: string;
  mint: string;
  symbol: string;
  decimals: number;
  tokenAmount?: string;
  fiatCurrency: FiatCurrency;
  fiatAmount: number;
  mode: GiftEnvelopeMode;
  envelopePubkey?: string;
  txSignature?: string;
  createdAt: string;
}

export interface JupiterQuoteSummary {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  outUsdValue: number | null;
  priceImpactPct: number | null;
  routeLabel: string;
  provider: "jupiter-ultra" | "jupiter-swap-v1";
}

/** Shared server response metadata for cache & tier transparency. */
export interface ApiResponseMeta {
  tier: ApiTier;
  fetchedAt: string;
  cached?: boolean;
  sourceEndpoints: string[];
}

/** Complete server evaluation bundle returned for a single giftable Solana token. */
export interface TokenEvaluationResponse {
  asset: GiftAsset;
  seal: GiftSafeSeal;
  history: HistoricalStory | null;
  cashoutQuote: JupiterQuoteSummary | null;
  meta: ApiResponseMeta;
}

/** Response shape for curated shelf / trending / new pool discovery endpoints. */
export interface DiscoveryAssetsResponse {
  assets: GiftAsset[];
  meta: ApiResponseMeta;
}
