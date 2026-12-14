import {
  getCoinGeckoTier,
  getCuratedGiftAssets,
  getDiscoverAssets,
  getHistoricalStory,
  getProHolderExtras,
  getTokenInfoRaw,
  getTokenWithTopPoolsRaw,
  mapSingleTokenToGiftAsset,
  toNum,
  UpstreamApiError,
  type GtPoolAttributes,
  type GtResource,
  type GtTokenInfoAttributes,
} from "./coingecko";
import { CURATED_GIFTS_BY_MINT, SOL_MINT, USDC_MINT } from "./curated-gifts";
import { getGiftCashoutQuote } from "./jupiter";
import {
  SUNWRAP_RUBRIC_DISCLAIMER,
  type CoinGeckoEvidenceItem,
  type FriendlyCheck,
  type GiftAsset,
  type GiftSafeSeal,
  type GtScoreDetails,
  type HolderDistribution,
  type JupiterQuoteSummary,
  type SealVerdict,
  type TokenEvaluationResponse,
} from "./types";

function formatUsdCompact(value: number): string {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(2)}`;
}

function formatUsdExact(value: number): string {
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function parseAuthorityRevoked(raw: string | null | undefined): boolean | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "no" || normalized === "false" || normalized === "revoked") {
    return true;
  }
  if (normalized === "yes" || normalized === "true" || normalized === "active") {
    return false;
  }
  return null;
}

function computePoolAgeDays(createdAtIso: string | null | undefined): number | null {
  if (!createdAtIso) return null;
  const ts = Date.parse(createdAtIso);
  if (!Number.isFinite(ts)) return null;
  const diffDays = (Date.now() - ts) / (24 * 60 * 60 * 1000);
  return Math.max(0, Number(diffDays.toFixed(1)));
}

function isRegulatedIssuerAsset(
  asset: GiftAsset,
  info: GtTokenInfoAttributes | null
): boolean {
  if (asset.isRwa || asset.mint === USDC_MINT) return true;
  const curated = CURATED_GIFTS_BY_MINT.get(asset.mint);
  if (curated?.isRwa) return true;
  const cats = (info?.gt_category_ids ?? []).map((c) => c.toLowerCase());
  if (
    cats.some(
      (c) =>
        c.includes("rwa") ||
        c.includes("stock") ||
        c.includes("gold") ||
        c.includes("stablecoin") ||
        c.includes("tokenized")
    )
  ) {
    return true;
  }
  const cgId = (asset.coingeckoId ?? info?.coingecko_coin_id ?? "").toLowerCase();
  return (
    cgId.includes("xstock") ||
    cgId.includes("pax-gold") ||
    cgId.includes("tether-gold") ||
    cgId === "usd-coin"
  );
}

export interface BuildSealInput {
  asset: GiftAsset;
  amountUsd: number;
  info: GtTokenInfoAttributes | null;
  topPool: GtResource<GtPoolAttributes> | null;
  cashoutQuote: JupiterQuoteSummary | null;
  infoEndpoint: string;
  tokenEndpoint: string;
  proExtras?: GiftSafeSeal["proExtras"];
}

/**
 * Pure deterministic builder for Sunwrap's Gift-Safe Seal.
 * Translates raw CoinGecko, GeckoTerminal, and Jupiter telemetry into
 * clear plain-English gift guidance plus an auditable Evidence Receipt.
 */
export function buildGiftSafeSeal(input: BuildSealInput): GiftSafeSeal {
  const {
    asset,
    amountUsd,
    info,
    topPool,
    cashoutQuote,
    infoEndpoint,
    tokenEndpoint,
    proExtras,
  } = input;

  const regulated = isRegulatedIssuerAsset(asset, info);
  const isNativeSol = asset.mint === SOL_MINT;
  const isCuratedStaple = CURATED_GIFTS_BY_MINT.has(asset.mint);

  const gtScore = toNum(info?.gt_score);
  const gtScoreDetails: GtScoreDetails | null = info?.gt_score_details
    ? {
        pool: toNum(info.gt_score_details.pool),
        transaction: toNum(info.gt_score_details.transaction),
        creation: toNum(info.gt_score_details.creation),
        info: toNum(info.gt_score_details.info),
        holders: toNum(info.gt_score_details.holders),
      }
    : null;

  const holderCount = toNum(info?.holders?.count);
  const distRaw = info?.holders?.distribution_percentage;
  const top10Percent = toNum(distRaw?.top_10);
  const top11to20 = toNum(distRaw?.["11_20"]);
  const top21to40 = toNum(distRaw?.["21_40"]);
  const restPct = toNum(distRaw?.rest);
  const holderDistribution: HolderDistribution | null =
    top10Percent !== null
      ? {
          top10: Number(top10Percent.toFixed(2)),
          top11to20: top11to20 !== null ? Number(top11to20.toFixed(2)) : null,
          top21to40: top21to40 !== null ? Number(top21to40.toFixed(2)) : null,
          rest: restPct !== null ? Number(restPct.toFixed(2)) : null,
        }
      : null;
  const mintAuthorityRevoked = parseAuthorityRevoked(info?.mint_authority);
  const freezeAuthorityRevoked = parseAuthorityRevoked(info?.freeze_authority);
  const devHoldingPercent = toNum(info?.developer_holding_percentage);
  const launchpadGraduated =
    typeof info?.launchpad_details?.completed === "boolean"
      ? info.launchpad_details.completed
      : null;

  const poolAttr = topPool?.attributes;
  const poolLiquidityUsd =
    toNum(poolAttr?.reserve_in_usd) ?? asset.liquidityUsd ?? null;
  const poolAgeDays = computePoolAgeDays(poolAttr?.pool_created_at);
  const volume24hUsd =
    toNum(poolAttr?.volume_usd?.h24) ?? asset.volume24hUsd ?? null;
  const uniqueTraders24h = toNum(poolAttr?.transactions?.h24?.unique_traders);

  const realCashoutUsd =
    asset.mint === USDC_MINT
      ? Number(amountUsd.toFixed(2))
      : cashoutQuote?.outUsdValue !== null && cashoutQuote?.outUsdValue !== undefined
        ? Number(cashoutQuote.outUsdValue.toFixed(2))
        : null;

  const rawEfficiencyPct =
    realCashoutUsd !== null && amountUsd > 0
      ? (realCashoutUsd / amountUsd) * 100
      : null;

  const cashoutEfficiencyPct =
    rawEfficiencyPct !== null
      ? Number(Math.min(100, Math.max(0, rawEfficiencyPct)).toFixed(1))
      : null;

  const friendlyChecks: FriendlyCheck[] = [];
  const evidence: CoinGeckoEvidenceItem[] = [];

  const gtPoolUrl = asset.poolAddress
    ? `https://www.geckoterminal.com/solana/pools/${asset.poolAddress}`
    : `https://www.geckoterminal.com/solana/tokens/${asset.mint}`;
  const solscanUrl = `https://solscan.io/token/${asset.mint}`;
  const cgCoinUrl = asset.coingeckoId
    ? `https://www.coingecko.com/en/coins/${asset.coingeckoId}`
    : undefined;

  let hardFails = 0;
  let warnings = 0;

  // -------------------------------------------------------------------------
  // 1. Live Jupiter Cash-Out Check
  // -------------------------------------------------------------------------
  if (asset.mint === USDC_MINT) {
    friendlyChecks.push({
      id: "cashout",
      label: "Cash-out readiness",
      status: "pass",
      plainEnglish: `Already in digital dollars. A ${formatUsdExact(amountUsd)} envelope holds steady at ${formatUsdExact(amountUsd)}.`,
      detail: cashoutQuote ? `Live Jupiter route verified via ${cashoutQuote.routeLabel}` : undefined,
    });
  } else if (cashoutQuote && realCashoutUsd !== null && cashoutEfficiencyPct !== null) {
    if (cashoutEfficiencyPct >= 97) {
      friendlyChecks.push({
        id: "cashout",
        label: "Cash-out readiness",
        status: "pass",
        plainEnglish: `Smooth to cash out today. A ${formatUsdExact(amountUsd)} gift converts to about ${formatUsdExact(realCashoutUsd)} in USDC via Jupiter.`,
        detail: `${cashoutEfficiencyPct}% cash-out efficiency via ${cashoutQuote.routeLabel}`,
      });
    } else if (cashoutEfficiencyPct >= 90) {
      warnings += 1;
      friendlyChecks.push({
        id: "cashout",
        label: "Cash-out readiness",
        status: "warn",
        plainEnglish: `Some trading spread when cashing out. A ${formatUsdExact(amountUsd)} gift converts to about ${formatUsdExact(realCashoutUsd)} (${cashoutEfficiencyPct}%).`,
        detail: `Route: ${cashoutQuote.routeLabel}`,
      });
    } else {
      hardFails += 1;
      friendlyChecks.push({
        id: "cashout",
        label: "Cash-out readiness",
        status: "fail",
        plainEnglish: `Heavy loss when cashing out. A ${formatUsdExact(amountUsd)} gift would only convert to about ${formatUsdExact(realCashoutUsd)} (${cashoutEfficiencyPct}%).`,
        detail: `High slippage on ${cashoutQuote.routeLabel}`,
      });
    }

    evidence.push({
      label: "Live Cash-Out Valuation",
      plainEnglish: `Converts ${formatUsdExact(amountUsd)} of ${asset.symbol} to ${formatUsdExact(realCashoutUsd)} (${cashoutEfficiencyPct}% efficiency)`,
      rawValue: `${formatUsdExact(realCashoutUsd)} via ${cashoutQuote.routeLabel}`,
      endpoint:
        cashoutQuote.provider === "jupiter-ultra"
          ? "/ultra/v1/order"
          : "/swap/v1/quote",
      fieldPath: "outUsdValue / outAmount",
      source: "jupiter",
      externalUrl: `https://jup.ag/swap/${asset.mint}-${USDC_MINT}`,
    });
  } else if (!isCuratedStaple) {
    hardFails += 1;
    friendlyChecks.push({
      id: "cashout",
      label: "Cash-out readiness",
      status: "fail",
      plainEnglish:
        "No live Jupiter swap route to USDC was available for this gift size right now. The recipient may struggle to cash out.",
    });
  } else {
    friendlyChecks.push({
      id: "cashout",
      label: "Cash-out readiness",
      status: "info",
      plainEnglish:
        "Live Jupiter quote is temporarily busy, but deep Solana DEX pools are active for this asset.",
    });
  }

  // -------------------------------------------------------------------------
  // 2. Market Depth / Pool Liquidity
  // -------------------------------------------------------------------------
  if (poolLiquidityUsd !== null) {
    if (poolLiquidityUsd >= 250_000) {
      friendlyChecks.push({
        id: "liquidity",
        label: "Market depth",
        status: "pass",
        plainEnglish: `Deep, steady market with ${formatUsdCompact(poolLiquidityUsd)} sitting in active Solana liquidity.`,
        detail: asset.dexName ? `Primary pool on ${asset.dexName}` : undefined,
      });
    } else if (poolLiquidityUsd >= 50_000) {
      friendlyChecks.push({
        id: "liquidity",
        label: "Market depth",
        status: regulated || isCuratedStaple ? "pass" : "warn",
        plainEnglish: `Healthy everyday liquidity (${formatUsdCompact(poolLiquidityUsd)}) for typical gift amounts.`,
        detail: asset.dexName ? `Primary pool on ${asset.dexName}` : undefined,
      });
      if (!regulated && !isCuratedStaple) warnings += 1;
    } else if (poolLiquidityUsd >= 15_000) {
      warnings += 1;
      friendlyChecks.push({
        id: "liquidity",
        label: "Market depth",
        status: "warn",
        plainEnglish: `Modest liquidity (${formatUsdCompact(poolLiquidityUsd)}). Prices can move noticeably on larger swaps.`,
      });
    } else {
      hardFails += 1;
      friendlyChecks.push({
        id: "liquidity",
        label: "Market depth",
        status: "fail",
        plainEnglish: `Very thin pool (${formatUsdCompact(poolLiquidityUsd)}). Even small trades can swing the price sharply.`,
      });
    }

    evidence.push({
      label: "Active Pool Liquidity",
      plainEnglish: `${formatUsdCompact(poolLiquidityUsd)} pooled on ${asset.dexName ?? "Solana DEX"}`,
      rawValue: formatUsdExact(poolLiquidityUsd),
      endpoint: tokenEndpoint,
      fieldPath: "included[0].attributes.reserve_in_usd",
      source: "geckoterminal",
      externalUrl: gtPoolUrl,
    });
  }

  // -------------------------------------------------------------------------
  // 3. GeckoTerminal Score (GT Score)
  // -------------------------------------------------------------------------
  if (gtScore !== null) {
    const scoreRounded = Number(gtScore.toFixed(1));
    if (gtScore >= 75) {
      friendlyChecks.push({
        id: "gt-score",
        label: "Onchain health score",
        status: "pass",
        plainEnglish: `Strong GeckoTerminal health score (${scoreRounded} out of 100) across pool depth, activity, and token info.`,
      });
    } else if (gtScore >= 50) {
      warnings += 1;
      friendlyChecks.push({
        id: "gt-score",
        label: "Onchain health score",
        status: "warn",
        plainEnglish: `Moderate GeckoTerminal health score (${scoreRounded} out of 100). Newer or less established than mainstream picks.`,
      });
    } else {
      hardFails += 1;
      friendlyChecks.push({
        id: "gt-score",
        label: "Onchain health score",
        status: "fail",
        plainEnglish: `Low GeckoTerminal health score (${scoreRounded} out of 100). Limited history or weaker onchain signals.`,
      });
    }

    evidence.push({
      label: "GeckoTerminal Score (GT Score)",
      plainEnglish: `Composite onchain health score: ${scoreRounded}/100`,
      rawValue: `${scoreRounded} / 100`,
      endpoint: infoEndpoint,
      fieldPath: "data.attributes.gt_score",
      source: "geckoterminal",
      externalUrl: gtPoolUrl,
    });
  }

  // -------------------------------------------------------------------------
  // 4. Mint & Freeze Authority Safety (Regulated RWA / Stablecoin Aware!)
  // -------------------------------------------------------------------------
  if (regulated) {
    friendlyChecks.push({
      id: "authorities",
      label: "Issuer token controls",
      status: "info",
      plainEnglish:
        "Managed by a regulated issuer, which is normal for tokenized gold, stocks, and digital dollars so real-world backing stays compliant.",
      detail: `mint_authority: ${info?.mint_authority ?? "managed"}, freeze_authority: ${info?.freeze_authority ?? "managed"}`,
    });
  } else if (isNativeSol) {
    friendlyChecks.push({
      id: "authorities",
      label: "Token supply controls",
      status: "pass",
      plainEnglish:
        "Native Solana network currency with no single-creator freeze switch.",
    });
  } else if (mintAuthorityRevoked === true && freezeAuthorityRevoked === true) {
    friendlyChecks.push({
      id: "authorities",
      label: "Token supply controls",
      status: "pass",
      plainEnglish:
        "Supply is fixed and transfers cannot be frozen by the original token creator.",
    });
  } else if (mintAuthorityRevoked === false || freezeAuthorityRevoked === false) {
    hardFails += 1;
    const issues: string[] = [];
    if (mintAuthorityRevoked === false) issues.push("mint new supply");
    if (freezeAuthorityRevoked === false) issues.push("freeze recipient wallets");
    friendlyChecks.push({
      id: "authorities",
      label: "Token supply controls",
      status: "fail",
      plainEnglish: `Token creator still retains authority to ${issues.join(" and ")}. Not recommended for a gift envelope.`,
    });
  } else {
    friendlyChecks.push({
      id: "authorities",
      label: "Token supply controls",
      status: "info",
      plainEnglish:
        "Authority metadata was not reported for this mint. Double-check Solscan before sending large gifts.",
    });
  }

  if (info?.mint_authority || info?.freeze_authority) {
    evidence.push({
      label: "Mint & Freeze Authorities",
      plainEnglish: regulated
        ? "Regulated issuer controls (expected for compliant RWAs and USDC)"
        : `Mintable: ${info.mint_authority ?? "unknown"}, Freezable: ${info.freeze_authority ?? "unknown"}`,
      rawValue: `mint=${info.mint_authority ?? "unknown"}, freeze=${info.freeze_authority ?? "unknown"}`,
      endpoint: infoEndpoint,
      fieldPath: "data.attributes.mint_authority & freeze_authority",
      source: "geckoterminal",
      externalUrl: solscanUrl,
    });
  }

  // -------------------------------------------------------------------------
  // 5. Holder Count & Concentration Spread
  // -------------------------------------------------------------------------
  if (holderCount !== null || top10Percent !== null) {
    const holderStr =
      holderCount !== null ? holderCount.toLocaleString("en-US") : "unknown";
    const top10Str = top10Percent !== null ? `${top10Percent.toFixed(1)}%` : "unknown";

    if (regulated) {
      friendlyChecks.push({
        id: "holders",
        label: "Community & custodians",
        status: "info",
        plainEnglish: `${holderStr} Solana wallets hold ${asset.symbol}. Custodian vaults and DEX pools naturally hold a large share of issuer-backed assets.`,
        detail: top10Percent !== null ? `Top 10 accounts hold ${top10Str}` : undefined,
      });
    } else if (isNativeSol || isCuratedStaple) {
      friendlyChecks.push({
        id: "holders",
        label: "Holder community",
        status: "pass",
        plainEnglish: `Widely held across ${holderStr} Solana wallets, including major exchanges and protocol treasuries.`,
        detail: top10Percent !== null ? `Top 10 wallets/vaults hold ${top10Str}` : undefined,
      });
    } else if (
      (holderCount !== null && holderCount < 150) ||
      (top10Percent !== null && top10Percent > 55)
    ) {
      hardFails += 1;
      friendlyChecks.push({
        id: "holders",
        label: "Holder spread",
        status: "fail",
        plainEnglish: `Concentrated or tiny holder base (${holderStr} wallets, top 10 hold ${top10Str}). A single big wallet could move the price sharply.`,
      });
    } else if (
      (holderCount !== null && holderCount < 1000) ||
      (top10Percent !== null && top10Percent > 35)
    ) {
      warnings += 1;
      friendlyChecks.push({
        id: "holders",
        label: "Holder spread",
        status: "warn",
        plainEnglish: `Growing holder base (${holderStr} wallets, top 10 hold ${top10Str}). Moderately concentrated for a casual gift.`,
      });
    } else {
      friendlyChecks.push({
        id: "holders",
        label: "Holder spread",
        status: "pass",
        plainEnglish: `Broadly distributed across ${holderStr} Solana wallets with top 10 holding ${top10Str}.`,
      });
    }

    evidence.push({
      label: "Holders & Top-10 Concentration",
      plainEnglish: `${holderStr} wallets; top 10 hold ${top10Str}`,
      rawValue: `count=${holderStr}, top_10=${top10Str}`,
      endpoint: infoEndpoint,
      fieldPath: "data.attributes.holders",
      source: "geckoterminal",
      externalUrl: solscanUrl,
    });
  }

  // -------------------------------------------------------------------------
  // 6. Track Record, Pool Age & Launchpad Graduation
  // -------------------------------------------------------------------------
  if (poolAgeDays !== null) {
    if (poolAgeDays < 1 && !isCuratedStaple) {
      hardFails += 1;
      friendlyChecks.push({
        id: "age",
        label: "Track record",
        status: "fail",
        plainEnglish:
          "Brand-new liquidity pool launched less than 24 hours ago. Early tokens can be extremely volatile.",
      });
    } else if (poolAgeDays < 14 && !isCuratedStaple) {
      warnings += 1;
      friendlyChecks.push({
        id: "age",
        label: "Track record",
        status: "warn",
        plainEnglish: `Young pool (${Math.max(1, Math.round(poolAgeDays))} days old). Still building an established track record.`,
      });
    } else {
      const tradersText =
        uniqueTraders24h !== null
          ? ` with ${uniqueTraders24h.toLocaleString("en-US")} active traders in the past 24 hours`
          : "";
      friendlyChecks.push({
        id: "age",
        label: "Track record",
        status: "pass",
        plainEnglish: `Established Solana pool trading for ${Math.round(poolAgeDays)} days${tradersText}.`,
      });
    }

    evidence.push({
      label: "Pool Age & 24h Activity",
      plainEnglish: `${Math.round(poolAgeDays)} days live${volume24hUsd !== null ? `, ${formatUsdCompact(volume24hUsd)} 24h volume` : ""}`,
      rawValue: `age=${poolAgeDays}d, vol24h=${volume24hUsd !== null ? formatUsdExact(volume24hUsd) : "n/a"}, unique_traders=${uniqueTraders24h ?? "n/a"}`,
      endpoint: tokenEndpoint,
      fieldPath: "included[0].attributes.pool_created_at & volume_usd.h24",
      source: "geckoterminal",
      externalUrl: gtPoolUrl,
    });
  }

  if (launchpadGraduated === false && !isCuratedStaple) {
    warnings += 1;
    friendlyChecks.push({
      id: "launchpad",
      label: "Launchpad status",
      status: "warn",
      plainEnglish:
        "Still on a bonding curve and has not graduated to a full decentralized exchange pool yet.",
    });
  }

  if (devHoldingPercent !== null && devHoldingPercent > 8 && !regulated && !isCuratedStaple) {
    warnings += 1;
    friendlyChecks.push({
      id: "dev-holding",
      label: "Creator wallet share",
      status: "warn",
      plainEnglish: `Creator wallet still holds ${devHoldingPercent.toFixed(1)}% of supply.`,
    });
  }

  if (asset.coingeckoId) {
    evidence.push({
      label: "CoinGecko Catalog Listing",
      plainEnglish: `Verified CoinGecko asset ID: ${asset.coingeckoId}`,
      rawValue: asset.coingeckoId,
      endpoint: infoEndpoint,
      fieldPath: "data.attributes.coingecko_coin_id",
      source: "coingecko",
      externalUrl: cgCoinUrl,
    });
  }

  // -------------------------------------------------------------------------
  // Final Verdict Aggregation
  // -------------------------------------------------------------------------
  let verdict: SealVerdict;
  let headline: string;
  let summary: string;

  if (hardFails > 0) {
    verdict = "hold";
    headline = "Hold on before wrapping this one";
    summary =
      "Live onchain checks spotted high-risk traits (such as thin liquidity, a brand-new pool, creator controls, or steep cash-out loss). Consider picking a Gift-Safe staple or tokenized gold instead.";
  } else if (
    warnings >= 2 ||
    (poolLiquidityUsd !== null && poolLiquidityUsd < 50_000) ||
    (gtScore !== null && gtScore < 65 && !regulated) ||
    (cashoutEfficiencyPct !== null && cashoutEfficiencyPct < 95)
  ) {
    verdict = "caution";
    headline = "Wrap with a friendly heads-up";
    summary =
      "Tradable on Solana today, though a few onchain checks call for extra care on larger gift amounts. Review the CoinGecko Evidence Receipt before sealing.";
  } else {
    verdict = "gift-safe";
    headline = "Gift-Safe Seal approved";
    summary = regulated
      ? "Backed by deep Solana liquidity and live Jupiter cash-out routing, with clear issuer transparency verified via CoinGecko."
      : "Verified live across CoinGecko, GeckoTerminal, and Jupiter with healthy liquidity, broad ownership, and smooth cash-out today.";
  }

  return {
    verdict,
    headline,
    summary,
    friendlyChecks,
    gtScore: gtScore !== null ? Number(gtScore.toFixed(1)) : null,
    gtScoreDetails,
    holderCount,
    top10Percent: top10Percent !== null ? Number(top10Percent.toFixed(2)) : null,
    holderDistribution,
    mintAuthorityRevoked,
    freezeAuthorityRevoked,
    devHoldingPercent:
      devHoldingPercent !== null ? Number(devHoldingPercent.toFixed(2)) : null,
    poolLiquidityUsd,
    poolAgeDays,
    volume24hUsd,
    uniqueTraders24h,
    launchpadGraduated,
    cashoutEfficiencyPct,
    realCashoutUsd,
    isCustomRubric: true,
    rubricDisclaimer: SUNWRAP_RUBRIC_DISCLAIMER,
    evidence,
    proExtras,
  };
}

/**
 * Full end-to-end live evaluation pipeline for `/api/cg/evaluate`.
 * Supports any Solana mainnet mint OR the sentinel `"LIVE_RISKY_NEW_POOL"`,
 * which dynamically selects a genuine live newly launched Solana pool.
 */
export async function evaluateGiftToken(params: {
  mint: string;
  amountUsd: number;
}): Promise<TokenEvaluationResponse> {
  const amountUsd = Math.max(1, Math.min(100_000, params.amountUsd || 25));
  const sourceEndpoints: string[] = [];
  const isRiskyDemo = params.mint.trim() === "LIVE_RISKY_NEW_POOL";
  let resolvedMint = params.mint.trim();
  let fallbackAsset: GiftAsset | null = null;

  if (isRiskyDemo) {
    const riskyFeed = await getDiscoverAssets("risky-sample");
    const candidate =
      riskyFeed.assets.find(
        (a) =>
          a.priceUsd !== null &&
          a.priceUsd > 0 &&
          (a.liquidityUsd === null || a.liquidityUsd < 40_000)
      ) ?? riskyFeed.assets[0];

    if (!candidate) {
      throw new UpstreamApiError(
        "No live newly launched Solana pools returned from GeckoTerminal",
        503,
        "/onchain/networks/solana/new_pools"
      );
    }
    resolvedMint = candidate.mint;
    fallbackAsset = candidate;
    for (const ep of riskyFeed.meta.sourceEndpoints) {
      if (!sourceEndpoints.includes(ep)) sourceEndpoints.push(ep);
    }
  }

  // Fetch core token + top_pools, token /info, and Pro extras concurrently.
  // For LIVE_RISKY_NEW_POOL we already have fresh pool metrics from fallbackAsset,
  // so skip the redundant /tokens/{mint} call to save latency & keyless quota.
  const [tokenPoolsRes, tokenInfoRes, proExtrasRes] = await Promise.allSettled([
    isRiskyDemo
      ? Promise.reject(new Error("Skipped redundant tokenPools call for live risky pool"))
      : getTokenWithTopPoolsRaw(resolvedMint),
    getTokenInfoRaw(resolvedMint),
    getProHolderExtras(resolvedMint),
  ]);

  if (
    tokenPoolsRes.status === "rejected" &&
    tokenInfoRes.status === "rejected" &&
    !fallbackAsset
  ) {
    // If this is a curated gift mint, hydrate from cached live curated shelf / CoinGecko /coins/markets
    // instead of failing under keyless GeckoTerminal burst throttling.
    if (CURATED_GIFTS_BY_MINT.has(resolvedMint)) {
      try {
        const shelf = await getCuratedGiftAssets();
        const curatedLive = shelf.assets.find((a) => a.mint === resolvedMint);
        if (curatedLive && curatedLive.priceUsd !== null) {
          fallbackAsset = curatedLive;
          for (const ep of shelf.meta.sourceEndpoints) {
            if (!sourceEndpoints.includes(ep)) sourceEndpoints.push(ep);
          }
        }
      } catch {
        // Fall through to accurate upstream status propagation below
      }
    }

    if (!fallbackAsset) {
      const reasons = [tokenPoolsRes.reason, tokenInfoRes.reason];
      const statuses = reasons
        .filter((r): r is UpstreamApiError => r instanceof UpstreamApiError)
        .map((r) => r.status);
      // Never map upstream 429 or 5xx errors to HTTP 404
      const upstreamStatus = statuses.includes(429)
        ? 429
        : statuses.find((s) => s >= 500) ??
          (statuses.includes(404) ? 404 : 502);

      throw new UpstreamApiError(
        `Unable to load live Solana token data for ${resolvedMint} (upstream HTTP ${upstreamStatus})`,
        upstreamStatus,
        `/onchain/networks/solana/tokens/${resolvedMint}`
      );
    }
  }

  let tier = getCoinGeckoTier();
  let tokenEndpoint = `/onchain/networks/solana/tokens/${resolvedMint}`;
  let infoEndpoint = `/onchain/networks/solana/tokens/${resolvedMint}/info`;

  const infoAttr: GtTokenInfoAttributes | null =
    tokenInfoRes.status === "fulfilled"
      ? tokenInfoRes.value.data.data.attributes
      : null;

  if (tokenInfoRes.status === "fulfilled") {
    tier = tokenInfoRes.value.tier;
    infoEndpoint = tokenInfoRes.value.endpoint;
    if (!sourceEndpoints.includes(infoEndpoint)) sourceEndpoints.push(infoEndpoint);
  }

  let asset: GiftAsset | null = null;
  let topPool: GtResource<GtPoolAttributes> | null = null;

  if (tokenPoolsRes.status === "fulfilled") {
    tier = tokenPoolsRes.value.tier;
    tokenEndpoint = tokenPoolsRes.value.endpoint;
    if (!sourceEndpoints.includes(tokenEndpoint)) sourceEndpoints.push(tokenEndpoint);

    const tokData = tokenPoolsRes.value.data.data;
    const included = tokenPoolsRes.value.data.included;
    asset = mapSingleTokenToGiftAsset(tokData, included, infoAttr);

    const topPoolRef = tokData.relationships?.top_pools?.data?.[0]?.id;
    if (topPoolRef && included) {
      const found = included.find((inc) => inc.type === "pool" && inc.id === topPoolRef);
      if (found) {
        topPool = found as unknown as GtResource<GtPoolAttributes>;
      }
    }
  }

  if (!asset && fallbackAsset) {
    // Enrich live fallback asset with any decimals/logo/coingeckoId returned by /info
    asset = {
      ...fallbackAsset,
      decimals: infoAttr?.decimals ?? fallbackAsset.decimals,
      logoUrl:
        (infoAttr?.image_url && infoAttr.image_url !== "missing.png"
          ? infoAttr.image_url
          : null) ?? fallbackAsset.logoUrl,
      coingeckoId: infoAttr?.coingecko_coin_id ?? fallbackAsset.coingeckoId,
    };
  }

  // Construct asset from /info + curated metadata if token+pools endpoint missed
  if (!asset && infoAttr) {
    const curated = CURATED_GIFTS_BY_MINT.get(resolvedMint);
    asset = {
      mint: resolvedMint,
      symbol: curated?.symbol ?? infoAttr.symbol ?? "TOKEN",
      name: curated?.name ?? infoAttr.name ?? "Solana Token",
      decimals: infoAttr.decimals ?? curated?.decimals ?? 6,
      logoUrl: infoAttr.image_url || curated?.logoUrl || null,
      priceUsd: null,
      priceChange24h: null,
      marketCapUsd: null,
      fdvUsd: null,
      liquidityUsd: null,
      volume24hUsd: null,
      poolAddress: curated?.primaryPoolAddress ?? null,
      dexName: curated?.primaryDex ?? null,
      category: curated?.category ?? "custom",
      coingeckoId: curated?.coingeckoId ?? infoAttr.coingecko_coin_id ?? null,
      isRwa: curated?.isRwa ?? false,
      rwaId: curated?.rwaId ?? null,
      shortStory: curated?.shortStory,
    };
  }

  if (!asset) {
    throw new UpstreamApiError(
      `Token ${resolvedMint} not found on Solana`,
      404,
      tokenEndpoint
    );
  }

  let proExtras: GiftSafeSeal["proExtras"] | undefined;
  if (proExtrasRes.status === "fulfilled" && proExtrasRes.value) {
    proExtras = {
      topHolders: proExtrasRes.value.topHolders,
      holdersTrend: proExtrasRes.value.holdersTrend,
    };
    for (const ep of proExtrasRes.value.endpoints) {
      if (!sourceEndpoints.includes(ep)) sourceEndpoints.push(ep);
    }
  }

  // Fetch Jupiter live exit quote and historical sparkline story in parallel
  const [cashoutQuoteRes, historyRes] = await Promise.allSettled([
    getGiftCashoutQuote({
      mint: asset.mint,
      decimals: asset.decimals,
      priceUsd: asset.priceUsd,
      amountUsd,
    }),
    isRiskyDemo
      ? Promise.resolve(null)
      : getHistoricalStory({
          mint: asset.mint,
          symbol: asset.symbol,
          poolAddress: asset.poolAddress,
          coingeckoId: asset.coingeckoId,
          giftAmountUsd: amountUsd,
          days: 180,
        }),
  ]);

  const cashoutQuote =
    cashoutQuoteRes.status === "fulfilled" ? cashoutQuoteRes.value : null;
  const history =
    historyRes.status === "fulfilled" ? historyRes.value : null;

  if (cashoutQuote) {
    const jupEp =
      cashoutQuote.provider === "jupiter-ultra"
        ? "jupiter:/ultra/v1/order"
        : "jupiter:/swap/v1/quote";
    if (!sourceEndpoints.includes(jupEp)) sourceEndpoints.push(jupEp);
  }
  if (history && !sourceEndpoints.includes(history.sourceEndpoint)) {
    sourceEndpoints.push(history.sourceEndpoint);
  }

  const seal = buildGiftSafeSeal({
    asset,
    amountUsd,
    info: infoAttr,
    topPool,
    cashoutQuote,
    infoEndpoint,
    tokenEndpoint,
    proExtras,
  });

  return {
    asset,
    seal,
    history,
    cashoutQuote,
    meta: {
      tier,
      fetchedAt: new Date().toISOString(),
      sourceEndpoints,
    },
  };
}
