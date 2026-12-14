import {
  ACTIONS_CORS_HEADERS,
  BLOCKCHAIN_IDS,
  MEMO_PROGRAM_ID,
  createActionHeaders,
  createPostResponse,
  type ActionError,
  type ActionGetResponse,
  type ActionPostRequest,
  type LinkedAction,
} from "@solana/actions";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  unpackAccount,
  unpackMint,
} from "@solana/spl-token";
import {
  AddressLookupTableAccount,
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { type NextRequest } from "next/server";
import { createServerSolanaConnection } from "@/lib/solana-rpc-server";
import { CURATED_GIFTS_BY_MINT, SOL_MINT, USDC_MINT } from "@/lib/curated-gifts";
import { isValidSolanaAddress } from "@/lib/solana-envelope";
import {
  base64ToUint8Array,
  toRawTokenAmount,
} from "@/lib/solana-tx";
import type {
  FiatRatesResponse,
  SealVerdict,
  TokenEvaluationResponse,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const DEFAULT_BLINK_MINT = "Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re"; // GLDx
const FALLBACK_SOLANA_ICON =
  "https://coin-images.coingecko.com/coins/images/21629/large/solana.jpg?1696520989";

const ACTION_HEADERS = createActionHeaders({
  headers: ACTIONS_CORS_HEADERS,
  chainId: BLOCKCHAIN_IDS.mainnet,
  actionVersion: "2.2.1",
});

const PRESET_USD_AMOUNTS = [10, 25, 50] as const;

const JUPITER_SWAP_ENDPOINTS = [
  "https://api.jup.ag/swap/v1",
  "https://lite-api.jup.ag/swap/v1",
] as const;

interface BlinkTokenSnapshot {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  logoUrl: string;
  priceUsd: number | null;
  verdict: SealVerdict | null;
  verdictHeadline: string | null;
  gtScore: number | null;
}

interface SerializedJupiterInstruction {
  programId: string;
  accounts: Array<{
    pubkey: string;
    isSigner: boolean;
    isWritable: boolean;
  }>;
  data: string;
}

interface JupiterSwapInstructionsResponse {
  computeBudgetInstructions?: SerializedJupiterInstruction[];
  setupInstructions?: SerializedJupiterInstruction[];
  swapInstruction?: SerializedJupiterInstruction;
  cleanupInstruction?: SerializedJupiterInstruction;
  addressLookupTableAddresses?: string[];
  error?: string;
}

function sanitizeParam(value: string | null | undefined, maxLen: number): string {
  if (!value) return "";
  return value.trim().slice(0, maxLen);
}

function formatUsdPrice(price: number | null): string {
  if (price === null || !Number.isFinite(price) || price <= 0) {
    return "Live price unavailable";
  }
  if (price >= 1) {
    return `$${price.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (price >= 0.01) {
    return `$${price.toFixed(4)}`;
  }
  return `$${price.toFixed(6)}`;
}

function formatVerdictBadge(verdict: SealVerdict | null): string {
  if (verdict === "gift-safe") return "Gift-Safe Seal: Ready to gift";
  if (verdict === "caution") return "Heads-Up Seal: Newer or thinner market";
  if (verdict === "hold") return "Hold Notice: High risk detected";
  return "Live CoinGecko & GeckoTerminal valuation";
}

function getActionErrorResponse(message: string, status = 400): Response {
  const payload: ActionError = { message };
  return Response.json(payload, {
    status,
    headers: ACTION_HEADERS,
  });
}

function createServerRpcConnection(): Connection {
  // Resilient upstream chain: configured Helius/RPC -> publicnode -> mainnet-beta.
  return createServerSolanaConnection("confirmed");
}

function deserializeJupiterInstruction(
  ix: SerializedJupiterInstruction
): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((acc) => ({
      pubkey: new PublicKey(acc.pubkey),
      isSigner: acc.isSigner,
      isWritable: acc.isWritable,
    })),
    data: Buffer.from(base64ToUint8Array(ix.data)),
  });
}

function createMemoInstruction(
  memoText: string,
  signerPubkey: PublicKey
): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(MEMO_PROGRAM_ID),
    keys: [
      {
        pubkey: signerPubkey,
        isSigner: true,
        isWritable: false,
      },
    ],
    data: Buffer.from(memoText.slice(0, 180), "utf8"),
  });
}

function getServerJupiterHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  const apiKey = process.env.JUPITER_API_KEY?.trim();
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }
  return headers;
}

async function fetchJupiterTokenUsdPrice(
  mint: string,
  decimals: number
): Promise<number | null> {
  if (mint === USDC_MINT) return 1;
  const unitAmount = `1${"0".repeat(Math.max(0, Math.min(9, decimals)))}`;
  const scaleFactor =
    decimals > 9 ? 10 ** (decimals - 9) : 1;
  const headers = getServerJupiterHeaders();

  for (const baseUrl of JUPITER_SWAP_ENDPOINTS) {
    try {
      const url = new URL(`${baseUrl}/quote`);
      url.searchParams.set("inputMint", mint);
      url.searchParams.set("outputMint", USDC_MINT);
      url.searchParams.set("amount", unitAmount);
      url.searchParams.set("slippageBps", "50");

      const res = await fetch(url.toString(), {
        headers,
        signal: AbortSignal.timeout(6500),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { outAmount?: string };
      const outRaw = Number(json.outAmount);
      if (Number.isFinite(outRaw) && outRaw > 0) {
        return (outRaw / 1e6) * scaleFactor;
      }
    } catch {
      // Try next Jupiter endpoint.
    }
  }
  return null;
}

function getCoinGeckoConfig(): {
  baseUrl: string;
  headers: Record<string, string>;
  hasApiKey: boolean;
} {
  const proKey = process.env.COINGECKO_PRO_API_KEY?.trim();
  if (proKey) {
    return {
      baseUrl: "https://pro-api.coingecko.com/api/v3",
      headers: { Accept: "application/json", "x-cg-pro-api-key": proKey },
      hasApiKey: true,
    };
  }
  const demoKey = process.env.COINGECKO_DEMO_API_KEY?.trim();
  if (demoKey) {
    return {
      baseUrl: "https://api.coingecko.com/api/v3",
      headers: { Accept: "application/json", "x-cg-demo-api-key": demoKey },
      hasApiKey: true,
    };
  }
  return {
    baseUrl: "https://api.coingecko.com/api/v3",
    headers: { Accept: "application/json" },
    hasApiKey: false,
  };
}

/**
 * Fetches live token valuation & Gift-Safe Seal status from Sunwrap's `/api/cg/evaluate`
 * endpoint, with resilient CoinGecko v3 / GeckoTerminal / Jupiter live fallbacks.
 */
async function fetchBlinkTokenSnapshot(
  origin: string,
  mint: string,
  amountUsd = 25
): Promise<BlinkTokenSnapshot> {
  const curated = CURATED_GIFTS_BY_MINT.get(mint);

  // 1. Primary: Sunwrap's own `/api/cg/evaluate` route (full Gift-Safe Seal + CoinGecko data).
  try {
    const evalUrl = new URL("/api/cg/evaluate", origin);
    evalUrl.searchParams.set("mint", mint);
    evalUrl.searchParams.set("amountUsd", String(amountUsd));

    const res = await fetch(evalUrl.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });

    if (res.ok) {
      const evaluated = (await res.json()) as TokenEvaluationResponse;
      if (evaluated?.asset?.mint) {
        return {
          mint: evaluated.asset.mint,
          symbol: evaluated.asset.symbol || curated?.symbol || "TOKEN",
          name: evaluated.asset.name || curated?.name || "Solana Token",
          decimals:
            evaluated.asset.decimals ??
            curated?.decimals ??
            (mint === SOL_MINT ? 9 : 6),
          logoUrl:
            evaluated.asset.logoUrl ||
            curated?.logoUrl ||
            FALLBACK_SOLANA_ICON,
          priceUsd: evaluated.asset.priceUsd,
          verdict: evaluated.seal?.verdict ?? null,
          verdictHeadline: evaluated.seal?.headline ?? null,
          gtScore: evaluated.seal?.gtScore ?? null,
        };
      }
    }
  } catch {
    // Fall through cleanly to direct CoinGecko / GeckoTerminal lookup.
  }

  // 2. Resilient Fallback: CoinGecko Onchain API -> GeckoTerminal public v2 -> Jupiter live quote.
  let livePriceUsd: number | null = null;
  let liveSymbol = curated?.symbol ?? (mint === SOL_MINT ? "SOL" : "TOKEN");
  let liveName = curated?.name ?? (mint === SOL_MINT ? "Solana" : "Solana Token");
  let liveDecimals = curated?.decimals ?? (mint === SOL_MINT ? 9 : 6);
  let liveLogo = curated?.logoUrl ?? FALLBACK_SOLANA_ICON;
  let liveGtScore: number | null = null;
  let fallbackVerdict: SealVerdict | null = null;

  const cg = getCoinGeckoConfig();
  const candidateTokenEndpoints = [
    ...(cg.hasApiKey
      ? [
          {
            tokenUrl: `${cg.baseUrl}/onchain/networks/solana/tokens/${mint}`,
            infoUrl: `${cg.baseUrl}/onchain/networks/solana/tokens/${mint}/info`,
            headers: cg.headers,
          },
        ]
      : []),
    {
      tokenUrl: `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}`,
      infoUrl: `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}/info`,
      headers: { Accept: "application/json" },
    },
  ];

  for (const endpoint of candidateTokenEndpoints) {
    try {
      const [tokenRes, infoRes] = await Promise.all([
        fetch(endpoint.tokenUrl, {
          headers: endpoint.headers,
          signal: AbortSignal.timeout(6000),
        }),
        fetch(endpoint.infoUrl, {
          headers: endpoint.headers,
          signal: AbortSignal.timeout(6000),
        }).catch(() => null),
      ]);

      if (tokenRes.ok) {
        const json = (await tokenRes.json()) as {
          data?: {
            attributes?: {
              symbol?: string;
              name?: string;
              decimals?: number;
              image_url?: string;
              price_usd?: string;
              total_reserve_in_usd?: string;
            };
          };
        };
        const attrs = json.data?.attributes;
        if (attrs) {
          if (attrs.symbol) liveSymbol = attrs.symbol;
          if (attrs.name) liveName = attrs.name;
          if (typeof attrs.decimals === "number") liveDecimals = attrs.decimals;
          if (attrs.image_url && /^https:\/\//i.test(attrs.image_url)) {
            liveLogo = attrs.image_url;
          }
          const parsedPrice = Number(attrs.price_usd);
          if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
            livePriceUsd = parsedPrice;
          }
          const reserveUsd = Number(attrs.total_reserve_in_usd);
          if (Number.isFinite(reserveUsd)) {
            fallbackVerdict =
              reserveUsd >= 100_000
                ? "gift-safe"
                : reserveUsd >= 25_000
                  ? "caution"
                  : "hold";
          }
        }
      }

      if (infoRes && infoRes.ok) {
        const infoJson = (await infoRes.json()) as {
          data?: {
            attributes?: {
              gt_score?: number;
              image_url?: string;
            };
          };
        };
        const infoAttrs = infoJson.data?.attributes;
        if (typeof infoAttrs?.gt_score === "number") {
          liveGtScore = infoAttrs.gt_score;
          if (liveGtScore >= 70 && fallbackVerdict !== "hold") {
            fallbackVerdict = "gift-safe";
          } else if (liveGtScore < 45) {
            fallbackVerdict = "hold";
          }
        }
        if (infoAttrs?.image_url && /^https:\/\//i.test(infoAttrs.image_url)) {
          liveLogo = infoAttrs.image_url;
        }
      }

      if (livePriceUsd !== null) break;
    } catch {
      // Try next upstream endpoint.
    }
  }

  // 3. CoinGecko /simple/price keyless fallback for known CoinGecko IDs.
  if (livePriceUsd === null && curated?.coingeckoId) {
    try {
      const simpleRes = await fetch(
        `${cg.baseUrl}/simple/price?ids=${encodeURIComponent(curated.coingeckoId)}&vs_currencies=usd`,
        {
          headers: cg.headers,
          signal: AbortSignal.timeout(6000),
        }
      );
      if (simpleRes.ok) {
        const simpleJson = (await simpleRes.json()) as Record<
          string,
          { usd?: number }
        >;
        const price = simpleJson[curated.coingeckoId]?.usd;
        if (typeof price === "number" && Number.isFinite(price) && price > 0) {
          livePriceUsd = price;
        }
      }
    } catch {
      // Fall through to Jupiter live quote.
    }
  }

  // 4. Final live DEX price fallback via Jupiter Swap v1 if CoinGecko/GT both 429'd.
  if (livePriceUsd === null) {
    livePriceUsd = await fetchJupiterTokenUsdPrice(mint, liveDecimals);
  }

  return {
    mint,
    symbol: liveSymbol,
    name: liveName,
    decimals: liveDecimals,
    logoUrl: liveLogo,
    priceUsd: livePriceUsd,
    verdict: fallbackVerdict,
    verdictHeadline: null,
    gtScore: liveGtScore,
  };
}

/**
 * Fetches live SOL price in USD via Sunwrap's `/api/cg/fiat` with CoinGecko,
 * GeckoTerminal, and Jupiter live quote fallbacks.
 */
async function fetchLiveSolPriceUsd(origin: string): Promise<number> {
  try {
    const fiatUrl = new URL("/api/cg/fiat", origin);
    const res = await fetch(fiatUrl.toString(), {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const data = (await res.json()) as FiatRatesResponse;
      const solUsd = data.solPrices?.usd;
      if (typeof solUsd === "number" && Number.isFinite(solUsd) && solUsd > 0) {
        return solUsd;
      }
    }
  } catch {
    // Fall through to CoinGecko / GeckoTerminal / Jupiter live SOL price.
  }

  const cg = getCoinGeckoConfig();
  try {
    const cgRes = await fetch(
      `${cg.baseUrl}/simple/price?ids=solana&vs_currencies=usd`,
      {
        headers: cg.headers,
        signal: AbortSignal.timeout(6000),
      }
    );
    if (cgRes.ok) {
      const json = (await cgRes.json()) as { solana?: { usd?: number } };
      const price = json.solana?.usd;
      if (typeof price === "number" && Number.isFinite(price) && price > 0) {
        return price;
      }
    }
  } catch {
    // Try GeckoTerminal next.
  }

  try {
    const gtRes = await fetch(
      `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${SOL_MINT}`,
      {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (gtRes.ok) {
      const json = (await gtRes.json()) as {
        data?: { attributes?: { price_usd?: string } };
      };
      const price = Number(json.data?.attributes?.price_usd);
      if (Number.isFinite(price) && price > 0) {
        return price;
      }
    }
  } catch {
    // Try Jupiter live SOL/USDC quote next.
  }

  const jupPrice = await fetchJupiterTokenUsdPrice(SOL_MINT, 9);
  if (jupPrice && jupPrice > 0) {
    return jupPrice;
  }

  throw new Error("Could not fetch live SOL market price to size this gift.");
}

/**
 * OPTIONS /api/actions/gift
 * Required by the Solana Actions / Blinks CORS specification.
 */
export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: ACTION_HEADERS,
  });
}

/**
 * GET /api/actions/gift?mint=<mint>&to=<name>&from=<name>&msg=<note>&recipient=<optionalPubkey>
 * Returns a rich Solana Action card with live CoinGecko price, Gift-Safe Seal badge,
 * preset USD gift buttons ($10, $25, $50), custom amount, and recipient wallet input.
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const searchParams = request.nextUrl.searchParams;

  const rawMint = searchParams.get("mint")?.trim() ?? "";
  const mint = isValidSolanaAddress(rawMint) ? rawMint : DEFAULT_BLINK_MINT;
  const toName = sanitizeParam(searchParams.get("to"), 60);
  const fromName = sanitizeParam(searchParams.get("from"), 60);
  const note = sanitizeParam(searchParams.get("msg"), 200);
  const prefilledRecipient = searchParams.get("recipient")?.trim() ?? "";
  const hasValidRecipient = isValidSolanaAddress(prefilledRecipient);

  const snapshot = await fetchBlinkTokenSnapshot(origin, mint, 25);

  const title = toName
    ? `Gift ${snapshot.symbol} to ${toName} via Sunwrap`
    : `Gift ${snapshot.symbol} (${snapshot.name}) via Sunwrap`;

  const descParts: string[] = [];
  if (note) {
    descParts.push(fromName ? `"${note}" (From ${fromName})` : `"${note}"`);
  } else if (fromName) {
    descParts.push(`A Solana gift card wrapped by ${fromName}.`);
  }

  const priceLine = `Live price: ${formatUsdPrice(snapshot.priceUsd)}.`;
  const sealLine =
    snapshot.gtScore !== null
      ? `${formatVerdictBadge(snapshot.verdict)} (GT Score ${snapshot.gtScore.toFixed(0)}/100).`
      : `${formatVerdictBadge(snapshot.verdict)}.`;

  descParts.push(`${priceLine} ${sealLine}`);
  descParts.push(
    "Computed by Sunwrap from live CoinGecko API & GeckoTerminal data."
  );

  const baseQuery = new URLSearchParams();
  baseQuery.set("mint", snapshot.mint);
  if (toName) baseQuery.set("to", toName);
  if (fromName) baseQuery.set("from", fromName);
  if (note) baseQuery.set("msg", note);
  if (hasValidRecipient) baseQuery.set("recipient", prefilledRecipient);

  const baseHref = `/api/actions/gift?${baseQuery.toString()}`;

  const actions: LinkedAction[] = hasValidRecipient
    ? [
        ...PRESET_USD_AMOUNTS.map(
          (usd): LinkedAction => ({
            type: "transaction",
            label: `Gift $${usd}`,
            href: `${baseHref}&amountUsd=${usd}`,
          })
        ),
        {
          type: "transaction",
          label: `Send Custom ${snapshot.symbol} Gift`,
          href: `${baseHref}&amountUsd={amount}`,
          parameters: [
            {
              type: "number",
              name: "amount",
              label: "Gift amount in USD (e.g. 25)",
              required: true,
              min: 1,
              max: 10000,
            },
          ],
        },
      ]
    : [
        ...PRESET_USD_AMOUNTS.map(
          (usd): LinkedAction => ({
            type: "transaction",
            label: `Gift $${usd}`,
            href: `${baseHref}&amountUsd=${usd}&recipient={recipient}`,
            parameters: [
              {
                type: "text",
                name: "recipient",
                label: "Recipient Solana wallet address",
                required: true,
              },
            ],
          })
        ),
        {
          type: "transaction",
          label: `Send Custom ${snapshot.symbol} Gift`,
          href: `${baseHref}&amountUsd={amount}&recipient={recipient}`,
          parameters: [
            {
              type: "number",
              name: "amount",
              label: "Gift amount in USD (e.g. 25)",
              required: true,
              min: 1,
              max: 10000,
            },
            {
              type: "text",
              name: "recipient",
              label: "Recipient Solana wallet address",
              required: true,
            },
          ],
        },
      ];

  const payload: ActionGetResponse = {
    type: "action",
    icon: snapshot.logoUrl,
    title,
    description: descParts.join(" "),
    label: `Gift ${snapshot.symbol}`,
    links: {
      actions,
    },
  };

  return Response.json(payload, {
    status: 200,
    headers: ACTION_HEADERS,
  });
}

/**
 * POST /api/actions/gift
 * Validates sender `account` and `recipient`, builds a real Solana mainnet transaction
 * (native SOL transfer, direct SPL/Token-2022 transfer if held, or Jupiter Swap v1
 * swap-to-gift transaction), and returns an official `ActionPostResponse`.
 */
export async function POST(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const searchParams = request.nextUrl.searchParams;

  let body: ActionPostRequest;
  try {
    body = (await request.json()) as ActionPostRequest;
  } catch {
    return getActionErrorResponse("Invalid JSON request body.", 400);
  }

  const rawAccount = typeof body?.account === "string" ? body.account.trim() : "";
  if (!isValidSolanaAddress(rawAccount)) {
    return getActionErrorResponse(
      "Missing or invalid sender Solana account address.",
      400
    );
  }

  const bodyData =
    body.data && typeof body.data === "object"
      ? (body.data as Record<string, string | string[] | undefined>)
      : {};

  const getFieldValue = (key: string): string => {
    const fromQuery = searchParams.get(key)?.trim();
    if (fromQuery) return fromQuery;
    const fromBody = bodyData[key];
    if (Array.isArray(fromBody)) return (fromBody[0] ?? "").trim();
    return typeof fromBody === "string" ? fromBody.trim() : "";
  };

  const rawRecipient = getFieldValue("recipient");
  if (!isValidSolanaAddress(rawRecipient)) {
    return getActionErrorResponse(
      "Please provide a valid recipient Solana wallet address.",
      400
    );
  }

  const rawMint = searchParams.get("mint")?.trim() || DEFAULT_BLINK_MINT;
  if (!isValidSolanaAddress(rawMint)) {
    return getActionErrorResponse("Invalid gift token mint address.", 400);
  }

  const rawAmountStr = getFieldValue("amountUsd") || getFieldValue("amount") || "25";
  const parsedAmountUsd = Number(rawAmountStr);
  if (!Number.isFinite(parsedAmountUsd) || parsedAmountUsd < 1 || parsedAmountUsd > 10000) {
    return getActionErrorResponse(
      "Gift amount must be between $1 and $10,000 USD.",
      400
    );
  }
  const amountUsd = Math.round(parsedAmountUsd * 100) / 100;

  const toName = sanitizeParam(searchParams.get("to"), 60);
  const fromName = sanitizeParam(searchParams.get("from"), 60);
  const note = sanitizeParam(searchParams.get("msg"), 140);

  const senderPubkey = new PublicKey(rawAccount);
  const recipientPubkey = new PublicKey(rawRecipient);
  const connection = createServerRpcConnection();

  try {
    const [snapshot, solPriceUsd] = await Promise.all([
      fetchBlinkTokenSnapshot(origin, rawMint, amountUsd),
      fetchLiveSolPriceUsd(origin),
    ]);

    const solAmount = amountUsd / solPriceUsd;
    const solLamports = Math.max(10_000, Math.round(solAmount * 1e9));
    const memoLabel = [
      `Sunwrap Gift ($${amountUsd.toFixed(2)} ${snapshot.symbol})`,
      toName ? `To ${toName}` : "",
      fromName ? `From ${fromName}` : "",
      note ? `: ${note}` : "",
    ]
      .filter(Boolean)
      .join(" ");

    // Path 1: Native SOL gift transfer.
    if (rawMint === SOL_MINT) {
      const tx = new Transaction();
      tx.add(
        SystemProgram.transfer({
          fromPubkey: senderPubkey,
          toPubkey: recipientPubkey,
          lamports: solLamports,
        }),
        createMemoInstruction(memoLabel, senderPubkey)
      );

      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash("confirmed");
      tx.feePayer = senderPubkey;
      tx.recentBlockhash = blockhash;
      tx.lastValidBlockHeight = lastValidBlockHeight;

      const responsePayload = await createPostResponse({
        fields: {
          type: "transaction",
          transaction: tx,
          message: `Wrapped $${amountUsd.toFixed(2)} (${solAmount.toFixed(4)} SOL) for ${toName || rawRecipient.slice(0, 6)} via Sunwrap.`,
        },
      });

      return Response.json(responsePayload, {
        status: 200,
        headers: ACTION_HEADERS,
      });
    }

    // Path 2: SPL / Token-2022 gift (batch mint + candidate classic/T22 ATAs in 1 RPC call!).
    const mintPubkey = new PublicKey(rawMint);
    const classicSenderAta = getAssociatedTokenAddressSync(
      mintPubkey,
      senderPubkey,
      false,
      TOKEN_PROGRAM_ID
    );
    const t22SenderAta = getAssociatedTokenAddressSync(
      mintPubkey,
      senderPubkey,
      false,
      TOKEN_2022_PROGRAM_ID
    );
    const classicRecipientAta = getAssociatedTokenAddressSync(
      mintPubkey,
      recipientPubkey,
      false,
      TOKEN_PROGRAM_ID
    );
    const t22RecipientAta = getAssociatedTokenAddressSync(
      mintPubkey,
      recipientPubkey,
      false,
      TOKEN_2022_PROGRAM_ID
    );

    const [
      mintAccountInfo,
      classicSenderInfo,
      t22SenderInfo,
      classicRecipientInfo,
      t22RecipientInfo,
    ] = await connection.getMultipleAccountsInfo(
      [
        mintPubkey,
        classicSenderAta,
        t22SenderAta,
        classicRecipientAta,
        t22RecipientAta,
      ],
      "confirmed"
    );

    if (!mintAccountInfo) {
      return getActionErrorResponse(
        `Token mint ${rawMint} was not found on Solana mainnet.`,
        400
      );
    }

    const isToken2022 = mintAccountInfo.owner.equals(TOKEN_2022_PROGRAM_ID);
    const tokenProgramId = isToken2022 ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
    const senderAta = isToken2022 ? t22SenderAta : classicSenderAta;
    const senderAtaInfo = isToken2022 ? t22SenderInfo : classicSenderInfo;
    const recipientAta = isToken2022 ? t22RecipientAta : classicRecipientAta;
    const recipientAtaInfo = isToken2022
      ? t22RecipientInfo
      : classicRecipientInfo;

    let decimals = snapshot.decimals;
    try {
      decimals = unpackMint(mintPubkey, mintAccountInfo, tokenProgramId).decimals;
    } catch {
      // Retain snapshot decimals.
    }

    // Path 2A: If sender already holds enough of the gift token, send directly (supports SPL + Token-2022 + new recipient ATA).
    if (senderAtaInfo && snapshot.priceUsd && snapshot.priceUsd > 0) {
      try {
        const parsedSenderAta = unpackAccount(
          senderAta,
          senderAtaInfo,
          tokenProgramId
        );
        const tokenQty = amountUsd / snapshot.priceUsd;
        const requiredRaw = toRawTokenAmount(tokenQty, decimals);

        if (requiredRaw > BigInt(0) && parsedSenderAta.amount >= requiredRaw) {
          const tx = new Transaction();
          if (!recipientAtaInfo) {
            tx.add(
              createAssociatedTokenAccountIdempotentInstruction(
                senderPubkey,
                recipientAta,
                recipientPubkey,
                mintPubkey,
                tokenProgramId
              )
            );
          }
          tx.add(
            createTransferCheckedInstruction(
              senderAta,
              mintPubkey,
              recipientAta,
              senderPubkey,
              requiredRaw,
              decimals,
              [],
              tokenProgramId
            ),
            createMemoInstruction(memoLabel, senderPubkey)
          );

          const { blockhash, lastValidBlockHeight } =
            await connection.getLatestBlockhash("confirmed");
          tx.feePayer = senderPubkey;
          tx.recentBlockhash = blockhash;
          tx.lastValidBlockHeight = lastValidBlockHeight;

          const responsePayload = await createPostResponse({
            fields: {
              type: "transaction",
              transaction: tx,
              message: `Sent $${amountUsd.toFixed(2)} of ${snapshot.symbol} directly to ${toName || rawRecipient.slice(0, 6)} via Sunwrap.`,
            },
          });

          return Response.json(responsePayload, {
            status: 200,
            headers: ACTION_HEADERS,
          });
        }
      } catch {
        // Fall through to Jupiter Swap v1 swap-to-gift flow.
      }
    }

    // Path 2B: Sender pays in SOL -> Jupiter Swap v1 swaps SOL into gift token & delivers directly to recipient ATA!
    const jupHeaders = getServerJupiterHeaders();
    let quoteResponse: Record<string, unknown> | null = null;
    let activeSwapBase: string = JUPITER_SWAP_ENDPOINTS[0];

    for (const baseUrl of JUPITER_SWAP_ENDPOINTS) {
      try {
        const quoteUrl = new URL(`${baseUrl}/quote`);
        quoteUrl.searchParams.set("inputMint", SOL_MINT);
        quoteUrl.searchParams.set("outputMint", rawMint);
        quoteUrl.searchParams.set("amount", String(solLamports));
        quoteUrl.searchParams.set("slippageBps", "100");

        const qRes = await fetch(quoteUrl.toString(), {
          headers: jupHeaders,
          signal: AbortSignal.timeout(7000),
        });
        if (qRes.ok) {
          const qData = (await qRes.json()) as Record<string, unknown>;
          if (qData.outAmount && qData.outAmount !== "0") {
            quoteResponse = qData;
            activeSwapBase = baseUrl;
            break;
          }
        }
      } catch {
        // Try next Jupiter endpoint.
      }
    }

    if (!quoteResponse) {
      return getActionErrorResponse(
        `Could not find an active Jupiter swap route from SOL into ${snapshot.symbol}.`,
        400
      );
    }

    // If recipient ATA already exists, Jupiter `/swap` builds a single atomic VersionedTransaction directly to recipient!
    if (recipientAtaInfo) {
      const swapRes = await fetch(`${activeSwapBase}/swap`, {
        method: "POST",
        headers: {
          ...jupHeaders,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          quoteResponse,
          userPublicKey: senderPubkey.toBase58(),
          destinationTokenAccount: recipientAta.toBase58(),
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: "auto",
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (swapRes.ok) {
        const swapJson = (await swapRes.json()) as {
          swapTransaction?: string;
        };
        if (swapJson.swapTransaction) {
          const versionedTx = VersionedTransaction.deserialize(
            base64ToUint8Array(swapJson.swapTransaction)
          );
          const responsePayload = await createPostResponse({
            fields: {
              type: "transaction",
              transaction: versionedTx,
              message: `Swapping ~$${amountUsd.toFixed(2)} of SOL into ${snapshot.symbol} and delivering directly to ${toName || rawRecipient.slice(0, 6)} via Sunwrap & Jupiter.`,
            },
          });

          return Response.json(responsePayload, {
            status: 200,
            headers: ACTION_HEADERS,
          });
        }
      }
    }

    // Recipient ATA does not exist yet: compose atomic create-recipient-ATA + Jupiter swap instructions!
    const ixRes = await fetch(`${activeSwapBase}/swap-instructions`, {
      method: "POST",
      headers: {
        ...jupHeaders,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        quoteResponse,
        userPublicKey: senderPubkey.toBase58(),
        destinationTokenAccount: recipientAta.toBase58(),
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
        prioritizationFeeLamports: "auto",
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!ixRes.ok) {
      return getActionErrorResponse(
        `Jupiter could not prepare a swap-to-gift transaction for ${snapshot.symbol}.`,
        502
      );
    }

    const ixData = (await ixRes.json()) as JupiterSwapInstructionsResponse;
    if (!ixData.swapInstruction) {
      return getActionErrorResponse(
        ixData.error || `No swap instruction returned for ${snapshot.symbol}.`,
        502
      );
    }

    const instructions: TransactionInstruction[] = [];
    for (const ix of ixData.computeBudgetInstructions ?? []) {
      instructions.push(deserializeJupiterInstruction(ix));
    }

    // Ensure recipient ATA exists before Jupiter writes output tokens into it.
    instructions.push(
      createAssociatedTokenAccountIdempotentInstruction(
        senderPubkey,
        recipientAta,
        recipientPubkey,
        mintPubkey,
        tokenProgramId
      )
    );

    for (const ix of ixData.setupInstructions ?? []) {
      instructions.push(deserializeJupiterInstruction(ix));
    }
    instructions.push(deserializeJupiterInstruction(ixData.swapInstruction));
    if (ixData.cleanupInstruction) {
      instructions.push(deserializeJupiterInstruction(ixData.cleanupInstruction));
    }

    const altAddresses = (ixData.addressLookupTableAddresses ?? []).map(
      (addr) => new PublicKey(addr)
    );

    const lookupTables: AddressLookupTableAccount[] = [];
    if (altAddresses.length > 0) {
      const altInfos = await connection.getMultipleAccountsInfo(
        altAddresses,
        "confirmed"
      );
      for (let i = 0; i < altAddresses.length; i += 1) {
        const info = altInfos[i];
        if (info) {
          lookupTables.push(
            new AddressLookupTableAccount({
              key: altAddresses[i],
              state: AddressLookupTableAccount.deserialize(info.data),
            })
          );
        }
      }
    }

    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    const messageV0 = new TransactionMessage({
      payerKey: senderPubkey,
      recentBlockhash: blockhash,
      instructions,
    }).compileToV0Message(lookupTables);

    const versionedTx = new VersionedTransaction(messageV0);

    const responsePayload = await createPostResponse({
      fields: {
        type: "transaction",
        transaction: versionedTx,
        message: `Swapping ~$${amountUsd.toFixed(2)} of SOL into ${snapshot.symbol} and gifting it to ${toName || rawRecipient.slice(0, 6)} via Sunwrap & Jupiter.`,
      },
    });

    return Response.json(responsePayload, {
      status: 200,
      headers: ACTION_HEADERS,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unable to build gift transaction right now.";
    return getActionErrorResponse(message, 400);
  }
}
