# Sunwrap

**Wrap Solana's long tail, safely.**

- **Live App:** [https://sunwrap.vercel.app](https://sunwrap.vercel.app)
- **Live Solana Blink Card & Spec Inspector:** [https://sunwrap.vercel.app/blink](https://sunwrap.vercel.app/blink) (canonical URI: `solana-action:https://sunwrap.vercel.app/api/actions/gift`)
- **Public Repository:** [https://github.com/AshThunder/sunwrap](https://github.com/AshThunder/sunwrap)

Sunwrap is a consumer Solana gifting app that lets anyone wrap tokenized gold, tokenized stocks (xStocks), Solana staples, or any of Solana's 51M+ onchain tokens into a non-custodial Magic Claim Envelope, Solana Pay QR, or X Blink, backed by live CoinGecko safety checks and one-tap Jupiter cash-out.

Built from scratch in December 2026 for **Long Tail: A CoinGecko API Hackathon on Solana** (Consumer Apps track).

---

## Screenshots

| Sealed Keepsake Envelope (Hero Desk) | Unwrapped Card with Live Jupiter Cash-Out & Sparkline |
| :---: | :---: |
| ![Sealed GLDx keepsake envelope on Sunwrap hero desk](public/screenshots/01-hero-sealed.png) | ![Unwrapped GLDx card showing live CoinGecko price, historical sparkline, and Jupiter cash-out](public/screenshots/02-hero-unwrapped.png) |

| CoinGecko Evidence Receipt (5-Bar GT Score & Holder Distribution) | Gift Wrapping Studio (BONK, Live EUR Pricing & Lucky Envelope) |
| :---: | :---: |
| ![CoinGecko Evidence Receipt showing 5-bar GT Score, real 4-band holder distribution, and attribution](public/screenshots/03-evidence-receipt.png) | ![Gift Wrapping Studio configured with BONK, live EUR exchange rate, and Lucky Envelope occasion theme](public/screenshots/04-studio-lucky-envelope.png) |

---

## Quick Start & Setup

Sunwrap runs **100% live out of the box with zero API keys** (using CoinGecko Public v3, GeckoTerminal Public v2, and Jupiter keyless routing), and automatically unlocks higher rate limits plus Analyst Pro endpoints when keys are provided.

### Prerequisites
- Node.js 20+
- `pnpm` (`pnpm@10.29.2`)

### Local Development
```bash
# 1. Install dependencies
pnpm install

# 2. Copy the environment template (all keys are optional)
cp .env.example .env.local

# 3. Start the development server
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) to unwrap the live Hero Desk presets, inspect the CoinGecko Evidence Receipt, test a live newly launched risky Solana pool, or wrap your own envelope in the studio.

### Environment Configuration (`.env.example`)

See [`.env.example`](.env.example) for the complete variable list (placeholder values only, never commit `.env.local`):

| Variable | Scope | Required | Purpose |
| :--- | :--- | :--- | :--- |
| `COINGECKO_PRO_API_KEY` | Server-only | Optional | Routes `src/lib/coingecko.ts` to `https://pro-api.coingecko.com/api/v3` (`x-cg-pro-api-key`, 500 RPM) and automatically unlocks Analyst Pro endpoints (`/top_holders`, `/holders_chart`, and `/onchain/pools/megafilter`). |
| `COINGECKO_DEMO_API_KEY` | Server-only | Optional | Routes requests to `https://api.coingecko.com/api/v3` with `x-cg-demo-api-key` for higher free-tier throughput. |
| `JUPITER_API_KEY` | Server-only | Optional | Raises keyless throughput limits on Jupiter Ultra (`/ultra/v1/order`) and Swap v1 (`/swap/v1/quote`). |
| `HELIUS_API_KEY` | Server-only | Optional | Preferred server-side Helius mainnet RPC key used by `/api/solana/rpc` so RPC credentials never ship to the browser. |
| `SOLANA_RPC_URL` | Server-only | Optional | Full custom Solana mainnet RPC URL for `/api/solana/rpc` (auto-falls back to public RPCs if omitted). |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Public | Optional | Optional fallback RPC URL or bare Helius key (resolved server-side via `/api/solana/rpc`). |
| `NEXT_PUBLIC_APP_URL` | Public | Optional | Canonical origin used to build shareable `/gift` links and Solana Actions / Blinks URLs (set to `https://sunwrap.vercel.app` in production). |

### Production Build & Type Check
```bash
pnpm exec tsc --noEmit
pnpm build
pnpm start
```

---

## How Coingecko API is used

CoinGecko API data drives every core decision in Sunwrap, from global gift sizing and RWA pricing to real-time safety vetting across Solana's long tail.

All upstream calls live strictly on the server in [`src/lib/coingecko.ts`](src/lib/coingecko.ts) (integrating `@coingecko/coingecko-typescript` alongside typed REST helpers) and [`src/lib/gift-seal.ts`](src/lib/gift-seal.ts), exposed through Next.js proxy route handlers under [`src/app/api/cg/`](src/app/api/cg/). No CoinGecko key is ever exposed to the browser, and zero prices or metrics are mocked or hardcoded.

### Server Proxy Architecture & Rate-Limit Resilience
- **Tier Auto-Detection (`getCoinGeckoTier`):** Automatically chooses Pro (`pro-api.coingecko.com/api/v3`), Demo (`api.coingecko.com/api/v3`), or Public keyless mode based on server environment variables.
- **Caching & In-Flight Coalescing ([`src/lib/cache.ts`](src/lib/cache.ts)):** Bounded in-memory TTL cache (500-entry cap) with simultaneous in-flight request deduplication, stale-on-error resilience (serving only previously fetched live responses during transient upstream throttling), polite burst pacing for keyless public calls, and CDN `Cache-Control` (`s-maxage` + `stale-while-revalidate`).

### Live CoinGecko & Onchain Endpoints Used

| App Route | Upstream CoinGecko / Onchain Endpoints | Role in Sunwrap |
| :--- | :--- | :--- |
| `GET /api/cg/fiat` | `/simple/price` (`usd-coin,solana`), fallback `/exchange_rates` | Live exchange rates across 10 global currencies (USD, EUR, GBP, SGD, MYR, JPY, NGN, BRL, AUD, CAD) so givers price cards in their local currency. |
| `GET /api/cg/curated` | `/coins/markets`, `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools`, `/rwas/markets` | Hydrates Sunwrap's 18-asset curated shelf (tokenized gold `GLDx`/`XAUt0`/`PAXG`, BackedFi xStocks `NVDAx`/`SPYx`/`SPCXx`/`AAPLx`/`TSLAx`/`GOOGLx`/`QQQx`, Solana staples `SOL`/`USDC`/`JitoSOL`/`JUP`/`PYTH`/`RENDER`, and community picks `BONK`/`WIF`) plus underlying RWA reference prices. |
| `GET /api/cg/discover` | `/onchain/networks/solana/trending_pools`, `/onchain/networks/solana/new_pools`, and (Analyst Pro) `/onchain/pools/megafilter` | Powers live trending Solana pools, fresh pool discovery, and the one-click **"Test a Risky Pool"** demo on the Hero Desk. Megafilter uses `networks=solana&checks=good_gt_score,has_social` (omitting `no_honeypot`, which is unsupported on Solana). |
| `GET /api/cg/search` | `/onchain/networks/solana/tokens/{mint}?include=top_pools`, `/onchain/search/pools?network=solana` | Lets givers search any of Solana's 51M+ tokens by ticker, name, or pasted base58 mint address. |
| `GET /api/cg/evaluate` | `/onchain/networks/solana/tokens/{mint}?include=top_pools`, `/onchain/networks/solana/tokens/{mint}/info`, `/coins/{id}/market_chart`, `/onchain/networks/solana/pools/{pool}/ohlcv/{day\|hour}` | Builds the plain-English **Gift-Safe Seal**, 5-bar **GT Score breakdown** (`pool`, `transaction`, `creation`, `info`, `holders`), real 4-band holder distribution (`top_10`, `11_20`, `21_40`, `rest`), mint and freeze authority checks, pool age and volume metrics, and the historical **"What $X would be worth today"** sparkline. |
| `GET /api/cg/evaluate` *(Analyst Pro Auto-Upgrade)* | `/onchain/networks/solana/tokens/{mint}/top_holders`, `/onchain/networks/solana/tokens/{mint}/holders_chart` | Automatically enriches the Evidence Receipt drawer with top-10 wallet labels/balances and a 30-day holder count trend whenever `COINGECKO_PRO_API_KEY` is configured. |

### Regulated RWA Intelligence
In [`src/lib/gift-seal.ts`](src/lib/gift-seal.ts), Sunwrap identifies regulated real-world asset issuers (BackedFi xStocks, Paxos Gold, Tether Gold) and USDC using CoinGecko metadata and categories. Instead of triggering false-positive rug warnings for compliant issuer mint/freeze controls or custodian vaults, Sunwrap explains those controls in plain language as informational checks while still flagging unrevoked creator controls, thin liquidity, brand-new pools, or steep cash-out slippage on speculative long-tail tokens.

---

## How Solana is used

Sunwrap is built natively for Solana mainnet end to end, removing wallet friction for first-time recipients while staying 100% non-custodial.

1. **Non-Custodial Magic Claim Envelopes ([`src/lib/solana-envelope.ts`](src/lib/solana-envelope.ts), [`src/lib/solana-tx.ts`](src/lib/solana-tx.ts), [`src/app/gift/page.tsx`](src/app/gift/page.tsx)):**
   - When a giver seals an envelope, the browser generates a fresh ephemeral Ed25519 `Keypair` client-side.
   - The shareable `/gift` URL carries display metadata in query parameters and places the base58 ephemeral secret key strictly in the URL hash fragment (`#claim=<secret>`). Because browsers never transmit URL hash fragments in HTTP requests, Sunwrap's server never sees or stores the claim key.

2. **Dynamic SPL & Token-2022 Detection ([`src/lib/solana-tx.ts`](src/lib/solana-tx.ts), [`src/app/api/solana/envelope-balance/route.ts`](src/app/api/solana/envelope-balance/route.ts)):**
   - Before building funding or claim transactions, Sunwrap inspects each mint account on-chain to detect whether it is owned by classic `TOKEN_PROGRAM_ID` or `TOKEN_2022_PROGRAM_ID` (required by BackedFi xStocks such as `GLDx` and `NVDAx`), reads authoritative on-chain decimals, derives the matching Associated Token Accounts, and uses `createTransferCheckedInstruction`.
   - When claiming, Sunwrap checks for Token-2022 withheld transfer fees before closing empty envelope ATAs so rent reclamation never fails.
   - Live envelope status (`GET /api/solana/envelope-balance`) batches SOL lamports, mint ownership, and both candidate ATAs in a single `getMultipleAccountsInfo` RPC call.

3. **Gasless Recipient Claim (`0.003 SOL` Stipend):**
   - When funding an SPL or Token-2022 gift envelope, Sunwrap attaches a `0.003 SOL` (`3,000,000` lamports) stipend to the ephemeral envelope address.
   - Even a brand-new recipient with **0 SOL** can unwrap and claim: the browser reconstructs the envelope keypair from `#claim=`, builds and pre-signs a single transaction that creates the recipient's ATA (paid by the envelope), transfers 100% of the gift tokens, closes the empty envelope ATA to return rent to the recipient, and sweeps any leftover SOL cleanly to the recipient's wallet.

4. **Live Jupiter Cash-Out Valuation & 1-Tap Swap ([`src/lib/jupiter.ts`](src/lib/jupiter.ts), [`src/app/api/jupiter/quote/route.ts`](src/app/api/jupiter/quote/route.ts)):**
   - Every token check runs a live exit quote (`token -> USDC`, or `USDC -> SOL`) racing Jupiter Ultra (`/ultra/v1/order`) and Lite Ultra with automatic fallback to Swap v1 (`/swap/v1/quote`), showing both the giver and recipient what the gift actually cashes out for today.
   - On `/gift`, recipients can convert their claimed gift into USDC or SOL in one tap via `buildJupiterCashoutSwap`, which prepares a real `VersionedTransaction` via Jupiter Ultra or Swap v1.

5. **Official Solana Actions & Built-In Live Blink Card ([`src/app/blink/page.tsx`](src/app/blink/page.tsx), [`src/app/api/actions/gift/route.ts`](src/app/api/actions/gift/route.ts), [`public/actions.json`](public/actions.json)):**
   - Built with `@solana/actions` (`X-Action-Version: 2.2.1`, full Actions CORS headers, `OPTIONS`/`GET`/`POST`).
   - `GET /api/actions/gift` renders a live Blink card featuring the asset's CoinGecko price, Sunwrap Gift-Safe Seal badge, GT Score, `$10 / $25 / $50` presets, custom USD input, and recipient wallet address input.
   - `POST /api/actions/gift` builds a live mainnet transaction: native SOL transfer with SPL Memo, direct SPL/Token-2022 transfer when the sender already holds the token, or an atomic Jupiter Swap v1 `SOL -> gift token` delivered directly into the recipient's ATA (including V0 Address Lookup Tables and idempotent ATA creation).
   - Sunwrap hosts its own always-live interactive Blink Card & Actions Spec Inspector at [`/blink`](https://sunwrap.vercel.app/blink) (with safe zero-wallet POST simulation and decoded transaction inspection) and generates ready-to-share `/blink` links plus canonical `solana-action:` URIs for Phantom, Backpack, and Solflare.

6. **Solana Pay QR & Wallet Standard / Seeker MWA ([`src/components/solana/SolanaProvider.tsx`](src/components/solana/SolanaProvider.tsx)):**
   - Generates spec-compliant `solana:<recipient>?amount=...&spl-token=...` Solana Pay QR codes for mobile wallet funding.
   - Uses `@solana/wallet-adapter-react` with Wallet Standard auto-discovery for Phantom, Solflare, Backpack, and Solana Seeker Mobile Wallet Adapter.

---

## Project Structure

```text
public/
  actions.json                        # Solana Actions discovery rules
  screenshots/                        # 4 verified desktop screenshots
src/
  app/
    page.tsx                          # Home: Hero Desk + Gift Wrapping Studio
    gift/page.tsx                     # Dedicated full-screen recipient unwrap & claim flow
    blink/page.tsx                    # Always-live interactive Solana Blink card & spec inspector
    api/
      cg/curated/route.ts             # 18-asset curated shelf + RWA underlying prices
      cg/discover/route.ts            # Trending, new pools, risky sample, Pro megafilter
      cg/evaluate/route.ts            # Full Gift-Safe Seal, Evidence Receipt, sparkline & Jupiter quote
      cg/fiat/route.ts                # Live 10-currency global fiat exchange rates
      cg/search/route.ts              # Search 51M+ Solana tokens by ticker, name, or mint
      jupiter/quote/route.ts          # Live Jupiter Ultra / Swap v1 exit quote proxy
      solana/envelope-balance/route.ts# Batched on-chain SPL / Token-2022 envelope status
      actions/gift/route.ts           # Official @solana/actions Blink endpoint
  components/
    envelope/                         # GiftEnvelope, WaxSealBadge, PostageStamp, HistoricalSparkline, GiftUnwrapClient
    evidence/                         # EvidenceReceiptDrawer (5-bar GT Score, 4-band holders, proof links)
    layout/                           # Navbar, Footer, SunwrapLogo, FiatCurrencyContext
    solana/                           # SolanaProvider, WalletButton, BlinkPreviewClient
    studio/                           # HeroDesk, GiftStudio, SunwrapHomeClient
  lib/
    cache.ts                          # Server TTL cache + in-flight coalescing + stale fallback
    coingecko.ts                      # CoinGecko Core, RWA, Onchain & Analyst Pro client
    curated-gifts.ts                  # 18 verified Solana mints + 4 Hero Desk live presets
    gift-seal.ts                      # Deterministic Gift-Safe Seal rubric + Evidence Receipt builder
    jupiter.ts                        # Live Jupiter Ultra & Swap v1 quote racing
    solana-envelope.ts                # Ephemeral keypairs, #claim= URL encoding, Solana Pay & Blink URLs
    solana-tx.ts                      # Dynamic SPL/Token-2022 funding, gasless claim, Jupiter swap tx builder
    types.ts                          # Shared TypeScript contracts & KIT.md Rule #6 disclaimer
```

---

## Attribution & Independent Rubric Disclosure

- **Market, fiat, historical, and RWA data:** Powered by [CoinGecko API](https://www.coingecko.com/en/api/).
- **On-chain Solana DEX pool, GT Score, holder, and authority telemetry:** Provided by [GeckoTerminal](https://www.geckoterminal.com) via CoinGecko Onchain API.
- **Live swap routing and cash-out quotes:** Powered by [Jupiter](https://jup.ag).

**Independent Rubric Notice (`KIT.md` Rule #6):**
> The Gift-Safe Seal is computed by Sunwrap's transparent client/server rubric using live CoinGecko, GeckoTerminal, and Jupiter metrics. It is not an official CoinGecko rating, endorsement, or financial advice.

This disclosure is displayed visibly in both the Evidence Receipt drawer and the application footer alongside clickable attribution links to CoinGecko API, GeckoTerminal, and Jupiter.

---

## Vercel Deployment Guide

### Option A: Deploy via Vercel CLI
```bash
npm i -g vercel
vercel --prod
```

### Option B: Deploy via GitHub Import
1. Push this repository to a public GitHub repository.
2. Import the repository at [vercel.com/new](https://vercel.com/new) (Framework Preset: **Next.js**, Install Command: `pnpm install`, Build Command: `pnpm build`).
3. Configure Environment Variables in **Project Settings -> Environment Variables**:
   - `NEXT_PUBLIC_APP_URL` = `https://<your-deployment>.vercel.app` (important for shareable `/gift` links and Solana Actions / Blinks)
   - `COINGECKO_PRO_API_KEY` *(optional)*: unlocks 500 RPM + Analyst Pro `/top_holders`, `/holders_chart`, and `/onchain/pools/megafilter`
   - `COINGECKO_DEMO_API_KEY` *(optional)*: free Demo API key for higher public-tier throughput
   - `JUPITER_API_KEY` *(optional)*: free Jupiter Portal key from [portal.jup.ag](https://portal.jup.ag/)
   - `NEXT_PUBLIC_SOLANA_RPC_URL` *(optional)*: dedicated Solana mainnet RPC (e.g., Helius) for faster wallet balance checks and Blink POST transactions
4. Deploy and verify `https://<your-deployment>.vercel.app/actions.json` and `https://<your-deployment>.vercel.app/api/actions/gift`.
