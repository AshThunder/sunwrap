import {
  FIAT_CURRENCIES,
  type EnvelopeOccasion,
  type FiatCurrency,
  type FiatCurrencyMeta,
  type GiftAssetCategory,
} from "./types";

const CURRENCY_MAP: Record<FiatCurrency, FiatCurrencyMeta> = Object.fromEntries(
  FIAT_CURRENCIES.map((c) => [c.code, c])
) as Record<FiatCurrency, FiatCurrencyMeta>;

export function getCurrencyMeta(code: FiatCurrency): FiatCurrencyMeta {
  return CURRENCY_MAP[code] ?? CURRENCY_MAP.usd;
}

/**
 * Normalizes external or preset text so zero em-dashes or en-dashes appear in rendered UI copy.
 */
export function cleanCopy(text: string): string {
  return text
    .replace(/\s*[\u2013\u2014]\s*/g, ", ")
    .replace(/,\s*,/g, ",")
    .trim();
}

export function convertUsdToFiat(
  usdAmount: number,
  currency: FiatCurrency,
  rates: Partial<Record<FiatCurrency, number>> | null | undefined
): number {
  if (!Number.isFinite(usdAmount)) return 0;
  if (currency === "usd") return usdAmount;
  const rate = rates?.[currency];
  if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
    return usdAmount * rate;
  }
  return usdAmount;
}

export function convertFiatToUsd(
  fiatAmount: number,
  currency: FiatCurrency,
  rates: Partial<Record<FiatCurrency, number>> | null | undefined
): number {
  if (!Number.isFinite(fiatAmount)) return 0;
  if (currency === "usd") return fiatAmount;
  const rate = rates?.[currency];
  if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
    return fiatAmount / rate;
  }
  return fiatAmount;
}

export function formatFiat(
  amount: number | null | undefined,
  currency: FiatCurrency = "usd",
  options?: {
    compact?: boolean;
    includeCode?: boolean;
    stripWholeDecimals?: boolean;
  }
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "Unavailable";
  }
  const meta = getCurrencyMeta(currency);
  const abs = Math.abs(amount);

  let formatted: string;
  if (options?.compact && abs >= 1000) {
    formatted = `${meta.symbol}${formatCompactNumber(amount)}`;
  } else {
    const isWhole = Math.abs(amount - Math.round(amount)) < 1e-6;
    const decimals =
      options?.stripWholeDecimals && isWhole
        ? 0
        : abs > 0 && abs < 0.01 && meta.decimals > 0
          ? 4
          : meta.decimals;
    try {
      const numberPart = new Intl.NumberFormat("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }).format(amount);
      formatted = `${meta.symbol}${numberPart}`;
    } catch {
      formatted = `${meta.symbol}${amount.toFixed(decimals)}`;
    }
  }

  return options?.includeCode
    ? `${formatted} ${currency.toUpperCase()}`
    : formatted;
}

export function formatUsdPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) {
    return "Live price pending";
  }
  const abs = Math.abs(price);
  if (abs === 0) return "$0.00";
  if (abs >= 1000) {
    return `$${new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(price)}`;
  }
  if (abs >= 1) {
    return `$${price.toFixed(2)}`;
  }
  if (abs >= 0.01) {
    return `$${price.toFixed(4)}`;
  }
  if (abs >= 0.0001) {
    return `$${price.toFixed(6)}`;
  }
  return `$${price.toPrecision(3)}`;
}

export function formatCompactNumber(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${abs.toFixed(0)}`;
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unknown";
  }
  if (Math.abs(value) < 1000) {
    return `$${value.toFixed(0)}`;
  }
  return `$${formatCompactNumber(value)}`;
}

export function formatInteger(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unknown";
  }
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
    value
  );
}

export function formatSignedPercent(
  value: number | null | undefined,
  decimals = 1
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "0.0%";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(decimals)}%`;
}

export function formatTokenAmount(
  amount: number | null | undefined,
  symbol?: string
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return symbol ? `0 ${symbol}` : "0";
  }
  const abs = Math.abs(amount);
  let numStr: string;
  if (abs === 0) {
    numStr = "0";
  } else if (abs >= 10_000) {
    numStr = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 0,
    }).format(amount);
  } else if (abs >= 100) {
    numStr = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 2,
    }).format(amount);
  } else if (abs >= 1) {
    numStr = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 4,
    }).format(amount);
  } else if (abs >= 0.001) {
    numStr = amount.toFixed(5).replace(/0+$/, "").replace(/\.$/, "");
  } else {
    numStr = amount.toPrecision(4);
  }
  return symbol ? `${numStr} ${symbol}` : numStr;
}

export function computeTokenAmountFromUsd(
  usdAmount: number,
  priceUsd: number | null | undefined
): number | null {
  if (
    !Number.isFinite(usdAmount) ||
    usdAmount <= 0 ||
    priceUsd === null ||
    priceUsd === undefined ||
    !Number.isFinite(priceUsd) ||
    priceUsd <= 0
  ) {
    return null;
  }
  return usdAmount / priceUsd;
}

export function toRawTokenAmount(tokenAmount: number, decimals: number): bigint {
  if (!Number.isFinite(tokenAmount) || tokenAmount <= 0) return BigInt(0);
  const clampedDecimals = Math.max(0, Math.min(12, Math.floor(decimals)));
  const scaled = Math.floor(tokenAmount * 10 ** clampedDecimals);
  if (!Number.isFinite(scaled) || scaled <= 0) return BigInt(0);
  return BigInt(scaled);
}

export function truncateAddress(
  address: string,
  start = 6,
  end = 4
): string {
  if (!address) return "";
  if (address.length <= start + end + 3) return address;
  return `${address.slice(0, start)}...${address.slice(-end)}`;
}

export function formatPoolAge(days: number | null | undefined): string {
  if (days === null || days === undefined || !Number.isFinite(days)) {
    return "Unknown";
  }
  if (days < 1 / 24) {
    const mins = Math.max(1, Math.round(days * 24 * 60));
    return `${mins} min${mins === 1 ? "" : "s"}`;
  }
  if (days < 1) {
    const hrs = Math.max(1, Math.round(days * 24));
    return `${hrs} hr${hrs === 1 ? "" : "s"}`;
  }
  if (days < 60) {
    const rounded = Math.round(days);
    return `${rounded} day${rounded === 1 ? "" : "s"}`;
  }
  const months = Math.round(days / 30);
  return `${months} mo${months === 1 ? "" : "s"}`;
}

export function getPresetFiatAmounts(currency: FiatCurrency): number[] {
  switch (currency) {
    case "jpy":
      return [1500, 3000, 5000, 10000];
    case "ngn":
      return [10000, 25000, 50000, 100000];
    case "myr":
      return [50, 100, 200, 400];
    case "brl":
      return [50, 100, 250, 500];
    default:
      return [10, 25, 50, 100];
  }
}

export function getAssetCategoryLabel(
  category: GiftAssetCategory,
  isRwa?: boolean
): string {
  if (category === "rwa-gold") return "Gold-backed token";
  if (category === "rwa-stock") return "Tokenized stock";
  if (isRwa) return "Tokenized asset";
  if (category === "solana-staple") return "Solana favorite";
  if (category === "community") return "Community coin";
  if (category === "trending") return "Trending on Solana";
  if (category === "new-pool") return "Fresh Solana pool";
  return "Solana token";
}

export interface StarterNoteOption {
  label: string;
  text: string;
}

export interface OccasionThemeMeta {
  id: EnvelopeOccasion;
  label: string;
  shortLabel: string;
  trimHex: string;
  waxHex: string;
  envelopeHex: string;
  confettiColors: string[];
  starterNotes: StarterNoteOption[];
}

export const OCCASION_LIST: readonly OccasionThemeMeta[] = [
  {
    id: "holiday",
    label: "Winter Holiday",
    shortLabel: "Holiday",
    trimHex: "#1D4D3C",
    waxHex: "#A82E2B",
    envelopeHex: "#F3ECDF",
    confettiColors: ["#1D4D3C", "#D4A135", "#A82E2B", "#F3E8D2"],
    starterNotes: [
      {
        label: "Warm wishes",
        text: "Warmest holiday wishes! Tucked a bright little keepsake inside for the year ahead.",
      },
      {
        label: "Winter keepsake",
        text: "Happy holidays! Thought you might enjoy something that can shine long after December.",
      },
    ],
  },
  {
    id: "birthday",
    label: "Birthday",
    shortLabel: "Birthday",
    trimHex: "#B05E14",
    waxHex: "#B8422A",
    envelopeHex: "#F7ECDA",
    confettiColors: ["#D4A135", "#B8422A", "#E39B34", "#2D5F4C"],
    starterNotes: [
      {
        label: "Happy birthday",
        text: "Happy birthday! Here is a small gift for all the big ideas you are building this year.",
      },
      {
        label: "Sunny year ahead",
        text: "Wishing you a sunny year ahead. Open this whenever you like, keep it or cash it out.",
      },
    ],
  },
  {
    id: "thank-you",
    label: "Thank You",
    shortLabel: "Thank You",
    trimHex: "#2D5F4C",
    waxHex: "#7D5208",
    envelopeHex: "#EFECE0",
    confettiColors: ["#2D5F4C", "#D4A135", "#A3B899", "#F3E8D2"],
    starterNotes: [
      {
        label: "A little thank you",
        text: "Thank you so much for your help and kindness. Coffee and a small keepsake on me.",
      },
      {
        label: "Brighten your week",
        text: "Really appreciate everything you did. Hope this brightens your week.",
      },
    ],
  },
  {
    id: "lucky",
    label: "Lucky Envelope",
    shortLabel: "Lucky",
    trimHex: "#B52B24",
    waxHex: "#D4A135",
    envelopeHex: "#A82822",
    confettiColors: ["#B52B24", "#D4A135", "#F3C669", "#FFFDF9"],
    starterNotes: [
      {
        label: "Good fortune",
        text: "Wishing you good fortune, smooth journeys, and bright days in the season ahead.",
      },
      {
        label: "Fresh beginnings",
        text: "A lucky envelope for fresh beginnings and joyful surprises.",
      },
    ],
  },
  {
    id: "milestone",
    label: "Milestone",
    shortLabel: "Milestone",
    trimHex: "#214675",
    waxHex: "#214675",
    envelopeHex: "#EFECE6",
    confettiColors: ["#214675", "#D4A135", "#8DA7C9", "#FFFDF9"],
    starterNotes: [
      {
        label: "Big congratulations",
        text: "Congratulations on a huge milestone! So proud of everything you shipped.",
      },
      {
        label: "Next chapter",
        text: "To celebrate your big moment. May this little gift keep growing with your next chapter.",
      },
    ],
  },
] as const;

export function getOccasionMeta(occasion: EnvelopeOccasion): OccasionThemeMeta {
  return (
    OCCASION_LIST.find((o) => o.id === occasion) ?? OCCASION_LIST[0]
  );
}
