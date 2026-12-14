# Sunwrap: Superteam Earn Submission Kit

**Hackathon:** Long Tail: A CoinGecko API Hackathon on Solana  
**Target Track:** Track 1 - Consumer Apps (`https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data/`)  
**Hard Deadline:** `2026-12-15T23:59:59Z`  
**Important Rule:** Submit **Sunwrap** to **Consumer Apps ONLY**. Entering the same project into multiple tracks is a disqualifier.

---

## 1. Superteam Earn Submission Form (Copy-Paste Ready)

### Primary Submission Link (Live App URL)
```text
[PLACEHOLDER: https://your-sunwrap-app.vercel.app]
```

### Field 1: Public GitHub repository *(link, required)*
```text
[PLACEHOLDER: https://github.com/<your-github-username>/sunwrap]
```

### Field 2: Demo video, up to 3 minutes (YouTube, Loom or X), viewable by anyone with the link *(link, required)*
```text
[PLACEHOLDER: https://youtu.be/<video-id>  OR  https://www.loom.com/share/<id>  OR  https://x.com/<handle>/status/<id>]
```

### Field 3: Project name and one-line pitch *(text, required)*
```text
Sunwrap - Wrap tokenized gold, stocks, or any of Solana's 51M+ tokens into a non-custodial Magic Claim Envelope or X Blink, backed by live CoinGecko safety checks and one-tap Jupiter cash-out.
```

### Field 4: What role does Coingecko API play in your project? *(text, required)*
```text
CoinGecko API is the live intelligence engine behind Sunwrap's Gift-Safe Seal, global pricing, RWA curation, and long-tail discovery. Every request runs through our server-side Next.js proxy (/api/cg/*) with TTL caching, in-flight request coalescing, and stale-on-error resilience so zero keys are ever exposed client-side and zero metrics are mocked.

Specifically, Sunwrap uses:
1. Global Fiat Gift Sizing (/api/cg/fiat -> /simple/price with /exchange_rates fallback): Converts gifts across 10 everyday currencies (USD, EUR, GBP, SGD, MYR, JPY, NGN, BRL, AUD, CAD) so anyone can wrap a EUR 25 or S$50 card without thinking in token decimals.
2. Curated Gift Shelf & Tokenized RWAs (/api/cg/curated -> /coins/markets, /onchain/networks/solana/tokens/multi/{addresses}, and CoinGecko's /rwas/markets): Powers live pricing and underlying reference valuation for 18 verified Solana gifts including tokenized gold (GLDx, XAUt0, PAXG), BackedFi xStocks (NVDAx, SPYx, SPCXx, AAPLx, TSLAx, GOOGLx, QQQx), Solana staples (SOL, USDC, JitoSOL, JUP, PYTH, RENDER), and community picks (BONK, WIF).
3. Long-Tail Search & Live Risky Pool Detection (/api/cg/search & /api/cg/discover -> /onchain/search/pools, /onchain/networks/solana/tokens/{mint}, /trending_pools, /new_pools, and Analyst Pro /onchain/pools/megafilter): Lets users inspect any of Solana's 51M+ mints, and powers our one-click "Test a Risky Pool" demo that pulls a live newly launched pool in real time.
4. Gift-Safe Seal & Evidence Receipt (/api/cg/evaluate -> /onchain/networks/solana/tokens/{mint}?include=top_pools, /tokens/{mint}/info, /coins/{id}/market_chart, and /pools/{pool}/ohlcv/{day|hour}): Translates raw GT Score (with all 5 sub-bars), real 4-band holder distribution (top_10, 11_20, 21_40, rest), mint and freeze authorities, pool depth, pool age, and historical sparklines into plain-English verdicts (Gift-Safe, Caution, or Hold), with regulated RWA issuer awareness so tokenized stocks and gold are explained accurately instead of false-flagged.
5. Automatic Analyst Pro Upgrade: Adding COINGECKO_PRO_API_KEY automatically unlocks /onchain/networks/solana/tokens/{mint}/top_holders, /holders_chart (30-day holder trend), and /onchain/pools/megafilter.

Every data surface attributes CoinGecko API and GeckoTerminal with clickable links, and both the Evidence Receipt drawer and footer clearly disclose that the Gift-Safe Seal is Sunwrap's independent rubric, not an official CoinGecko rating or financial advice.
```

### Field 5: How does your project use Solana? *(text, required)*
```text
Sunwrap uses Solana end to end to make gifting long-tail tokens and RWAs feel as simple as handing someone a wax-sealed envelope, with zero backend custody and zero SOL required from the recipient:

1. Non-Custodial Magic Claim Envelopes: The giver's browser generates a fresh ephemeral Solana Ed25519 Keypair and encodes its secret strictly in the URL hash fragment (#claim=<base58>). Because browsers never transmit URL fragments to servers, Sunwrap never holds funds or sees claim keys.
2. Dynamic Classic SPL + Token-2022 Support: Sunwrap inspects each mint account on-chain to detect TOKEN_PROGRAM_ID vs TOKEN_2022_PROGRAM_ID (required by BackedFi xStocks like GLDx and NVDAx), verifies on-chain decimals, creates Associated Token Accounts idempotently, and checks for Token-2022 withheld transfer fees before closing empty envelope ATAs.
3. Gasless 0-SOL Recipient Claims: When funding an SPL or Token-2022 envelope, the giver attaches a 0.003 SOL stipend to the envelope address. When the recipient unwraps /gift, the browser signs the claim transaction with the ephemeral envelope keypair to create the recipient's ATA, transfer 100% of the gift tokens, close the empty envelope ATA to return rent, and sweep leftover SOL straight to the recipient, so a brand-new Solana user with 0 SOL can claim immediately.
4. Live Jupiter Cash-Out Quotes & 1-Tap Swap: Every evaluation runs a real Jupiter Ultra (/ultra/v1/order) or Swap v1 (/swap/v1/quote) exit quote into USDC so users see exact cash-out value before wrapping, and recipients can cash out claimed gifts into USDC or SOL in one tap.
5. Official Solana Actions & Blinks (/api/actions/gift + /actions.json): Built with @solana/actions (v2.2.1), serving live CoinGecko price and Gift-Safe Seal badges on X/Dialect Blinks and building real mainnet transactions on POST (native SOL with Memo, direct SPL/Token-2022 transfer, or an atomic Jupiter Swap v1 SOL-to-gift swap with Address Lookup Tables delivered straight to the recipient's ATA).
6. Solana Pay QR & Wallet Standard: Generates spec-compliant Solana Pay transfer QR codes and supports Phantom, Solflare, Backpack, and Solana Seeker Mobile Wallet Adapter via Wallet Standard.
```

### Field 6: Team members' X handles *(text, required)*
```text
[PLACEHOLDER: @your_x_handle]
```

### Field 7: Any feedback on building with Coingecko API? *(text, optional)*
```text
CoinGecko's unified /onchain endpoints plus the /rwas/markets endpoint made it dramatically faster to combine tokenized stocks/gold, global fiat FX, and Solana long-tail DEX telemetry in a single integration. The structured 5-part gt_score_details and 4-band holder distribution on /tokens/{mint}/info are especially helpful for building plain-English consumer safety explainers without needing third-party scrapers.

Two small Solana-specific additions would make future consumer builds even smoother:
1. Returning the on-chain token program ID (spl-token vs token-2022) directly on /onchain/networks/solana/tokens/{mint} so wallets and gifting apps handling xStocks/RWAs can prepare Token-2022 transfers without an extra RPC round-trip.
2. Expanding Solana support for automated rug/authority filters in /onchain/pools/megafilter (since no_honeypot is currently EVM-focused).
```

---

## 2. Demo Video Script & Shot List (2 Minutes 15 Seconds)

**Recording Setup Tips:**
- Record at `1920x1080` (or `1440x900` crisp desktop viewport), 100% browser zoom, bookmarks bar hidden, clean audio.
- Start on the deployed live URL (with Hero Desk sealed `GLDx` envelope visible above the fold).
- Keep the cursor steady and let animations (wax seal break, confetti, drawer slide-in) breathe for 1 second each.

| Time | Visual / Shot | Voiceover Script |
| :--- | :--- | :--- |
| **0:00 - 0:30** | **Shot 1: Hero Desk & Wax-Seal Break.** Show the sunlit stationery landing page with the sealed **GLDx (Gold xStock)** Winter Holiday envelope. Click the terracotta wax seal (or **"Open sample gift"**). Watch the flap open smoothly into the unwrapped card with live price, 6-month historical sparkline, green **Gift-Safe Seal**, and live **Jupiter cash-out** (`$50.00 -> ~$49.99`). | "Gifting crypto today feels like handing a friend a wallet address and hoping they do not get rugged. Meet **Sunwrap**: wrap tokenized gold, stocks, or any of Solana's 51 million tokens into a sunlit digital envelope anyone can open without knowing crypto jargon. Here is a $50 Winter Holiday gift of tokenized gold, GLDx. One tap breaks the wax seal, revealing live CoinGecko pricing, a real 6-month historical story, and what it actually cashes out for today on Jupiter." |
| **0:30 - 0:55** | **Shot 2: CoinGecko Evidence Receipt Drawer.** Click **"Inspect CoinGecko Evidence"** on the unwrapped GLDx card. Scroll smoothly down the drawer to show: (1) plain-English checks including regulated RWA issuer context, (2) 5-bar **GT Score** (`75.1/100`), (3) real 4-band holder distribution from GeckoTerminal, (4) clickable proof links (CoinGecko, GeckoTerminal, Solscan, Jupiter), and (5) the transparent Rule #6 rubric disclosure. Close the drawer. | "Behind every simple seal is a verifiable **CoinGecko Evidence Receipt**. Because GLDx is a regulated tokenized asset, Sunwrap recognizes the issuer controls and explains them calmly instead of throwing a false alarm. Below, you get GeckoTerminal's 5-factor GT Score, real 4-band holder distribution, and direct proof links to every endpoint. And as required, we clearly note that our Gift-Safe Seal is Sunwrap's own transparent rubric built on live CoinGecko and Jupiter data." |
| **0:55 - 1:20** | **Shot 3: Live Risky Pool Protection.** In the Hero Desk switcher strip, click the crimson **"Test a Risky Pool"** button. Pause 2 seconds as Sunwrap fetches a brand-new live Solana pool from `/onchain/networks/solana/new_pools` and runs a live Jupiter cash-out quote. Show the crimson **Hold** wax seal and steep cash-out drop (for example `$25 -> $0.01`). Tap to inspect the plain-English red flags (brand-new pool, thin liquidity, creator controls, or cash-out loss). | "Now watch what happens when someone tries to gift a sketchy long-tail token. Clicking **Test a Risky Pool** pulls a real, freshly launched Solana pool live from CoinGecko's onchain new pools feed and quotes a real Jupiter exit. Sunwrap instantly stamps a crimson **Hold** seal, warning that a $25 gift could lose almost its entire value on cash-out. Zero mocks, real protection before you wrap." |
| **1:20 - 1:50** | **Shot 4: Gift Wrapping Studio (EUR + BONK + Magic Link / Blink).** Scroll down to **#wrap** (Gift Wrapping Studio). Switch currency in the top navbar from `USD` to **`EUR (€)`** (powered by live CoinGecko FX). Select **BONK** (or type a mint/ticker in the live 51M+ search bar), choose the **Lucky Envelope** theme, enter a short note, and click to create the **Magic Claim Link** (highlight the `#claim=` client-side hash security note, the **Solana Pay QR**, and the **"Share as X Blink"** `dial.to` button). | "Ready to wrap your own? In the studio, switch to any of 10 global currencies priced live by CoinGecko. Let's wrap a 25 Euro Lucky Envelope of BONK, or search any of Solana's 51 million tokens by mint address. Sunwrap generates a non-custodial **Magic Claim Link** where the ephemeral key lives only in the URL hash fragment, never touching a server, plus a **Solana Pay QR** and an official **Solana Blink** so friends can gift right from X." |
| **1:50 - 2:15** | **Shot 5: Recipient Gasless Unwrap & Cash-Out.** Open the `/gift` recipient link in a clean tab. Tap the wax seal to trigger the celebration unwrap. Point out the **0-SOL gasless claim** (funded by the envelope's `0.003 SOL` stipend, supporting both SPL and Token-2022 xStocks) and the **1-Tap Cash Out to USDC / SOL** via Jupiter. End on the clean unwrapped card + Sunwrap wordmark. | "When your friend opens the link, there is no ten-tab dashboard. They break the wax seal, read your note, and claim straight to their Solana wallet with **zero SOL needed for gas**, because the envelope carries its own 0.003 SOL stipend and automatically handles both classic SPL and Token-2022 xStocks. And if they ever want digital dollars, Jupiter cash-out is one tap away. **Sunwrap**: wrap Solana's long tail, safely." |

---

## 3. Ready-to-Post X Launch Thread

### Post 1 (Hook + Attach 2:15 Demo Video or `01-hero-sealed.png`)
```text
Gifting someone crypto should feel like handing them a handwritten card, not pasting a mint address and praying they do not get rugged.

Meet Sunwrap: wrap tokenized gold (GLDx), NVIDIA xStock, or any of Solana's 51M+ tokens into a non-custodial Magic Claim Envelope or Blink.

Built for the @coingecko_api x @superteam Long Tail Hackathon:

[Attach Demo Video]
```

### Post 2 (Live CoinGecko Safety & Risky Pool Demo + Attach `03-evidence-receipt.png`)
```text
Every Sunwrap envelope runs live checks powered by @coingecko_api + GeckoTerminal + Jupiter before you seal it:

- 5-factor GT Score & real 4-band holder spread
- Regulated RWA awareness (no false rug alarms on BackedFi xStocks or gold)
- Live exit quote showing real USDC cash-out value
- One-click "Test a Risky Pool" pulls a live newly launched Solana pool and catches thin liquidity or steep slippage automatically

Full Evidence Receipt with clickable proof links included.
```

### Post 3 (Solana Magic Claim Envelopes, 0-SOL Claim & Blinks + Attach `04-studio-lucky-envelope.png`)
```text
Built natively for Solana so first-time recipients need zero crypto setup:

- Ephemeral keypair secret stays strictly in the #claim= URL hash (never hits a server)
- Auto-detects SPL & Token-2022 (xStocks/RWAs)
- 0.003 SOL stipend built in so recipients with 0 SOL claim gaslessly & reclaim ATA rent
- 10 global fiat currencies (USD, EUR, GBP, SGD, JPY, NGN & more)
- Official @solana/actions Blink at /api/actions/gift + Solana Pay QR
```

### Post 4 (CTA + Live Links)
```text
Try Sunwrap live right now (works 100% live out of the box, zero wallet needed to explore):

Live App: [PLACEHOLDER: https://your-sunwrap-app.vercel.app]
GitHub: [PLACEHOLDER: https://github.com/<your-handle>/sunwrap]

Huge thanks to @coingecko_api and @superteam for hosting Long Tail!
```

---

## 4. Final Pre-Flight Checklist (Deadline: `2026-12-15T23:59:59Z`)

- [ ] **GitHub Repository:** Create a public repo, push the clean commit history, and confirm `.env.local` and any API keys are absent from the repo and git history.
- [ ] **Vercel Production Deploy:** Deploy `main` / `master` to Vercel and set `NEXT_PUBLIC_APP_URL` to the exact production HTTPS URL (plus optional `COINGECKO_PRO_API_KEY`, `COINGECKO_DEMO_API_KEY`, `JUPITER_API_KEY`, and dedicated `NEXT_PUBLIC_SOLANA_RPC_URL`).
- [ ] **Live Smoke Test:** Open the deployed URL in an incognito window and verify:
  - [ ] Hero Desk loads `GLDx` sealed envelope and unwraps cleanly with live CoinGecko price, sparkline, and Jupiter cash-out.
  - [ ] Evidence Receipt drawer opens with 5-bar GT Score, 4-band holder distribution, attribution links, and Rule #6 disclosure.
  - [ ] Clicking **"Test a Risky Pool"** fetches a live newly launched Solana pool and displays the crimson **Hold** verdict.
  - [ ] Gift Wrapping Studio switches fiat currencies (e.g., `EUR`), searches any Solana mint, and generates a `/gift` link + Solana Pay QR + Blink URL.
  - [ ] `https://<your-domain>/actions.json` and `https://<your-domain>/api/actions/gift` return HTTP 200 and render on `https://dial.to`.
- [ ] **Demo Video (<= 3 min):** Record the 2:15 walkthrough above, upload to YouTube (Unlisted/Public), Loom, or X, and test the link in an incognito browser to ensure anyone with the link can watch it.
- [ ] **X Launch Post:** Replace the placeholders in Section 3 and publish the thread tagging `@coingecko_api` and `@superteam`.
- [ ] **Superteam Earn Submission:** Open the **Consumer Apps** track (`https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data/`), paste the live URL, GitHub URL, Demo Video URL, X handles, and copy-paste answers from Section 1, and submit before `2026-12-15T23:59:59Z`.
- [ ] **Single-Track Compliance:** Confirm Sunwrap is submitted **only** to Consumer Apps (never duplicate across multiple tracks).
