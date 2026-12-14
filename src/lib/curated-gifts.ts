import type { CuratedGiftCategory, EnvelopeOccasion } from "./types";

/**
 * Static registry metadata for Sunwrap's curated Solana gift shelf.
 *
 * Every mint below was live-verified on 2026-12-14 against CoinGecko's official
 * Solana token list (`tokens.coingecko.com/solana/all.json`) AND GeckoTerminal
 * Solana multi-token liquidity (`> $100k` top-pool liquidity and `> $100k` 24h volume).
 *
 * IMPORTANT: No prices, market caps, or liquidity figures are hardcoded here —
 * all market figures are fetched live at runtime from CoinGecko / GeckoTerminal / Jupiter.
 */
export interface CuratedGiftDefinition {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  coingeckoId: string;
  category: CuratedGiftCategory;
  isRwa: boolean;
  /** CoinGecko `/rwas/{id}` slug when applicable (e.g., "gold", "nvidia", "spacex"). */
  rwaId?: string;
  issuerName?: string;
  /** Official CoinGecko token logo URL (fallback if live response omits logo). */
  logoUrl: string;
  /** Verified primary Solana DEX pool address hint for instant OHLCV/pool fallback. */
  primaryPoolAddress: string;
  primaryDex: string;
  /** Warm, plain-English human story shown on the gift stationery card. */
  shortStory: string;
  /** Suggested default occasion badge in the Gift Wrapping Studio. */
  suggestedOccasion: EnvelopeOccasion;
}

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export const CURATED_GIFTS: readonly CuratedGiftDefinition[] = [
  // =========================================================================
  // Tokenized Gold on Solana (rwa-gold)
  // =========================================================================
  {
    mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re",
    symbol: "GLDx",
    name: "Gold xStock",
    decimals: 8,
    coingeckoId: "gold-xstock",
    category: "rwa-gold",
    isRwa: true,
    rwaId: "gold",
    issuerName: "BackedFi xStocks",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/66699/large/Ticker_GLD__Company_Name_Gold__size_200x200_2x.png?1750267259",
    primaryPoolAddress: "78ReVNMLGRWmjtf2HmBoHUe2pRcsctXTTbxJnbhchyze",
    primaryDex: "raydium-clmm",
    shortStory:
      "A modern digital keepsake tracking physical gold ETF shares — timeless value you can slip inside a holiday card.",
    suggestedOccasion: "holiday",
  },
  {
    mint: "AymATz4TCL9sWNEEV9Kvyz45CHVhDZ6kUgjTJPzLpU9P",
    symbol: "XAUt0",
    name: "Tether Gold",
    decimals: 6,
    coingeckoId: "tether-gold-tokens",
    category: "rwa-gold",
    isRwa: true,
    rwaId: "gold",
    issuerName: "Tether Gold",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/66560/large/XAUt0_Token_Icon_Gold.png?1749747942",
    primaryPoolAddress: "6QMHKtrN8f6aqDphoFFcbYWAm7m2KwXyfFFRDUiA9bum",
    primaryDex: "meteora",
    shortStory:
      "Fractional Swiss-vaulted gold bullion on Solana — a classic lucky gift with no safe deposit box required.",
    suggestedOccasion: "lucky",
  },
  {
    mint: "5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW",
    symbol: "PAXG",
    name: "PAX Gold",
    decimals: 6,
    coingeckoId: "pax-gold",
    category: "rwa-gold",
    isRwa: true,
    rwaId: "gold",
    issuerName: "Paxos Global",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/9519/large/asset-paxg.png?1785284785",
    primaryPoolAddress: "2yfN16vb3Fmmj7uFYPbfzyvYNAvSxEtNyd1dtXzzPvEx",
    primaryDex: "zerofi",
    shortStory:
      "Regulated London Good Delivery gold tokenized by Paxos — warm, sturdy, and recognizable to anyone.",
    suggestedOccasion: "milestone",
  },

  // =========================================================================
  // Tokenized Stocks & Index ETFs on Solana (rwa-stock)
  // =========================================================================
  {
    mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    symbol: "NVDAx",
    name: "NVIDIA xStock",
    decimals: 8,
    coingeckoId: "nvidia-xstock",
    category: "rwa-stock",
    isRwa: true,
    rwaId: "nvidia",
    issuerName: "BackedFi xStocks",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/55633/large/Ticker_NVDA__Company_Name_NVIDIA_Corp__size_200x200_2x.png?1746862704",
    primaryPoolAddress: "49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6",
    primaryDex: "raydium-clmm",
    shortStory:
      "A fractional piece of the AI hardware pioneer — a thoughtful birthday or graduation gift for builders and dreamers.",
    suggestedOccasion: "birthday",
  },
  {
    mint: "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W",
    symbol: "SPYx",
    name: "S&P 500 xStock",
    decimals: 8,
    coingeckoId: "sp500-xstock",
    category: "rwa-stock",
    isRwa: true,
    issuerName: "BackedFi xStocks",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/66695/large/Ticker_SPX__Company_Name_SP500__size_200x200_2x.png?1750266819",
    primaryPoolAddress: "4pCZCVEiYyT4efNdXUdL2tJF8VGMgiMXrZWq6FiNXhRw",
    primaryDex: "raydium-clmm",
    shortStory:
      "500 leading companies tucked into a single envelope — the calmest first investment you can give someone.",
    suggestedOccasion: "milestone",
  },
  {
    mint: "Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8",
    symbol: "SPCXx",
    name: "SpaceX xStock",
    decimals: 8,
    coingeckoId: "spacex-xstocks",
    category: "rwa-stock",
    isRwa: true,
    rwaId: "spacex",
    issuerName: "BackedFi xStocks",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/102173688/large/SPCXx.png?1780961372",
    primaryPoolAddress: "DUzBLHZ5RZdftPuWVijsvjupndogRM1adGJpsR7YTJro",
    primaryDex: "raydium-clmm",
    shortStory:
      "Tokenized SpaceX exposure on Solana — an unforgettable conversation-starter for anyone looking up at the stars.",
    suggestedOccasion: "birthday",
  },
  {
    mint: "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp",
    symbol: "AAPLx",
    name: "Apple xStock",
    decimals: 8,
    coingeckoId: "apple-xstock",
    category: "rwa-stock",
    isRwa: true,
    issuerName: "BackedFi xStocks",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/55586/large/Ticker_AAPL__Company_Name_Apple_Inc.__size_200x200_2x.png?1746807196",
    primaryPoolAddress: "ApniVWuZbZoruTAJdyJcLBA4AVw4DKGdV5fHxo6qrAZT",
    primaryDex: "raydium-clmm",
    shortStory:
      "A familiar slice of Apple that anyone understands on sight — crisp, iconic, and tradable 24/7.",
    suggestedOccasion: "thank-you",
  },
  {
    mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB",
    symbol: "TSLAx",
    name: "Tesla xStock",
    decimals: 8,
    coingeckoId: "tesla-xstock",
    category: "rwa-stock",
    isRwa: true,
    issuerName: "BackedFi xStocks",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/55638/large/Ticker_TSLA__Company_Name_Tesla_Inc.__size_200x200_2x.png?1746863299",
    primaryPoolAddress: "8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF",
    primaryDex: "raydium-clmm",
    shortStory:
      "Clean energy and robotics wrapped in a sunlit envelope — deeply liquid on Solana around the clock.",
    suggestedOccasion: "birthday",
  },
  {
    mint: "XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN",
    symbol: "GOOGLx",
    name: "Alphabet xStock",
    decimals: 8,
    coingeckoId: "alphabet-xstock",
    category: "rwa-stock",
    isRwa: true,
    issuerName: "BackedFi xStocks",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/55610/large/Ticker_GOOG__Company_Name_Alphabet_Inc.__size_200x200_2x.png?1746858803",
    primaryPoolAddress: "GxgCVoHKS4yWz2DqYML2vgXDLVHCwGSy76MMjbKejnZk",
    primaryDex: "orca",
    shortStory:
      "A share of the world's curiosity engine — easy to explain to family and friends in a single sentence.",
    suggestedOccasion: "thank-you",
  },
  {
    mint: "Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ",
    symbol: "QQQx",
    name: "Nasdaq 100 xStock",
    decimals: 8,
    coingeckoId: "nasdaq-xstock",
    category: "rwa-stock",
    isRwa: true,
    issuerName: "BackedFi xStocks",
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/66696/large/QQQx.png?1750266952",
    primaryPoolAddress: "GMjGLWzvK75LPetrgAmdeXnvxc4fUuQPwJxeQqTDU1aG",
    primaryDex: "raydium-clmm",
    shortStory:
      "One hundred of technology's biggest builders in a single card — diversified and liquid day or night.",
    suggestedOccasion: "milestone",
  },

  // =========================================================================
  // Solana Staples & Staking Yield (solana-staple)
  // =========================================================================
  {
    mint: SOL_MINT,
    symbol: "SOL",
    name: "Solana",
    decimals: 9,
    coingeckoId: "solana",
    category: "solana-staple",
    isRwa: false,
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989",
    primaryPoolAddress: "5Vft3zLgyn7MgVRDbDghUP9fQ21HBxQceLy4bdrGmfeJ",
    primaryDex: "raydium-clmm",
    shortStory:
      "The native currency of Solana — fast, welcoming, and ready to power someone's very first onchain adventure.",
    suggestedOccasion: "thank-you",
  },
  {
    mint: USDC_MINT,
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
    coingeckoId: "usd-coin",
    category: "solana-staple",
    isRwa: false,
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/6319/large/USDC.png?1769615602",
    primaryPoolAddress: "FKf9idvALq9JUERae8KFwpckCukUB8epqqe1SpThsWYy",
    primaryDex: "raydium-clmm",
    shortStory:
      "Digital dollars that arrive in a heartbeat — steady, familiar, and convertible anywhere in the world.",
    suggestedOccasion: "lucky",
  },
  {
    mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
    symbol: "JitoSOL",
    name: "Jito Staked SOL",
    decimals: 9,
    coingeckoId: "jito-staked-sol",
    category: "solana-staple",
    isRwa: false,
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/28046/large/JitoSOL_Token_Logo_Green.png?1779807693",
    primaryPoolAddress: "Hp53XEtt4S8SvPCXarsLSdGfZBuUr5mMmZmX2DRNXQKp",
    primaryDex: "orca",
    shortStory:
      "Solana that quietly earns staking rewards while it sits in the envelope — a gift that keeps growing.",
    suggestedOccasion: "milestone",
  },
  {
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    symbol: "JUP",
    name: "Jupiter",
    decimals: 6,
    coingeckoId: "jupiter-exchange-solana",
    category: "solana-staple",
    isRwa: false,
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/34188/large/jup.png?1704266489",
    primaryPoolAddress: "C8Gr6AUuq9hEdSYJzoEpNcdjpojPZwqG5MtQbeouNNwg",
    primaryDex: "meteora",
    shortStory:
      "The routing heart of Solana's swap ecosystem — beloved by builders and backed by deep onchain liquidity.",
    suggestedOccasion: "thank-you",
  },
  {
    mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
    symbol: "PYTH",
    name: "Pyth Network",
    decimals: 6,
    coingeckoId: "pyth-network",
    category: "solana-staple",
    isRwa: false,
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/31924/large/pyth.png?1701245725",
    primaryPoolAddress: "9n3dSLrERZQp95dHXywft7xV8D8xnGFLaUHtEhQVaXaC",
    primaryDex: "raydium-clmm",
    shortStory:
      "Real-time financial market data born on Solana — a crisp pick for the data nerd in your life.",
    suggestedOccasion: "thank-you",
  },
  {
    mint: "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof",
    symbol: "RENDER",
    name: "Render",
    decimals: 8,
    coingeckoId: "render-token",
    category: "solana-staple",
    isRwa: false,
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/11636/large/rndr.png?1696511529",
    primaryPoolAddress: "FZ8MJvdTPbp8juhtFCCzb7LsKunhexgzShGQ59SUJkNL",
    primaryDex: "raydium-clmm",
    shortStory:
      "Decentralized GPU compute for 3D artists and creative studios — a meaningful nod to makers and designers.",
    suggestedOccasion: "birthday",
  },

  // =========================================================================
  // Solana Community Curios (community)
  // =========================================================================
  {
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    symbol: "BONK",
    name: "Bonk",
    decimals: 5,
    coingeckoId: "bonk",
    category: "community",
    isRwa: false,
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1696527587",
    primaryPoolAddress: "5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9",
    primaryDex: "orca",
    shortStory:
      "Solana's playful community dog coin — millions of tokens fit inside a $10 holiday stocking stuffer.",
    suggestedOccasion: "lucky",
  },
  {
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    symbol: "WIF",
    name: "dogwifhat",
    decimals: 6,
    coingeckoId: "dogwifcoin",
    category: "community",
    isRwa: false,
    logoUrl:
      "https://coin-images.coingecko.com/coins/images/33566/large/dogwifhat.jpg?1702499428",
    primaryPoolAddress: "EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx",
    primaryDex: "raydium",
    shortStory:
      "A pup in a cozy pink knit beanie — pure winter-holiday charm with deep Solana DEX liquidity.",
    suggestedOccasion: "holiday",
  },
] as const;

export const CURATED_GIFTS_BY_MINT: ReadonlyMap<string, CuratedGiftDefinition> =
  new Map(CURATED_GIFTS.map((gift) => [gift.mint, gift]));

export function getCuratedGiftByMint(
  mint: string
): CuratedGiftDefinition | undefined {
  return CURATED_GIFTS_BY_MINT.get(mint);
}

/**
 * Hero Live Preview Envelope presets — 3 vetted curated gifts plus 1 dynamic
 * live newly-launched Solana pool fetched at runtime so visitors can watch
 * the Gift-Safe Seal catch real risk on demand.
 */
export interface HeroGiftPreset {
  id: string;
  label: string;
  badge: string;
  mint: string | "LIVE_RISKY_NEW_POOL";
  occasion: EnvelopeOccasion;
  toName: string;
  fromName: string;
  fiatAmount: number;
  message: string;
}

export const HERO_GIFT_PRESETS: readonly HeroGiftPreset[] = [
  {
    id: "holiday-gold",
    label: "Gold Keepsake",
    badge: "GLDx",
    mint: "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re",
    occasion: "holiday",
    toName: "Maya",
    fromName: "Elena",
    fiatAmount: 50,
    message:
      "Warmest wishes for the winter season — tucked a tiny piece of tokenized gold inside so it shines long after December.",
  },
  {
    id: "birthday-nvidia",
    label: "Birthday Stock",
    badge: "NVDAx",
    mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    occasion: "birthday",
    toName: "Sam",
    fromName: "Rina",
    fiatAmount: 35,
    message:
      "Happy birthday! Here is a small slice of NVIDIA on Solana for all the big ideas you are building this year.",
  },
  {
    id: "milestone-jitosol",
    label: "Growing SOL",
    badge: "JitoSOL",
    mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
    occasion: "milestone",
    toName: "Kai",
    fromName: "Devon",
    fiatAmount: 25,
    message:
      "Congrats on shipping your first launch! This staked SOL quietly compounds while you celebrate.",
  },
  {
    id: "live-risky-demo",
    label: "Test a Risky Pool",
    badge: "Live New Pool",
    mint: "LIVE_RISKY_NEW_POOL",
    occasion: "lucky",
    toName: "Alex",
    fromName: "Sunwrap Safety Demo",
    fiatAmount: 25,
    message:
      "Watch how Sunwrap's Gift-Safe Seal inspects a brand-new live Solana pool in real time before you ever wrap it.",
  },
] as const;
