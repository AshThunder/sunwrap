import { type NextRequest } from "next/server";
import { forwardSolanaJsonRpc } from "@/lib/solana-rpc-server";

/**
 * POST /api/solana/rpc
 *
 * Same-origin Solana JSON-RPC 2.0 proxy for the browser wallet flow.
 *
 * Solana's public mainnet RPC answers browser requests (anything with an `Origin`
 * header) with HTTP 403 "Access forbidden". This route forwards an allowlisted set
 * of wallet/transaction methods server-to-server through a failover chain
 * (configured Helius/RPC -> solana-rpc.publicnode.com -> api.mainnet-beta.solana.com),
 * keeping private RPC keys out of the client bundle.
 */

const MAX_BODY_BYTES = 256 * 1024;
const MAX_BATCH_SIZE = 25;

const ALLOWED_METHODS = new Set<string>([
  "getAccountInfo",
  "getMultipleAccounts",
  "getLatestBlockhash",
  "getBalance",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getSignatureStatuses",
  "getSignaturesForAddress",
  "getTransaction",
  "simulateTransaction",
  "sendTransaction",
  "getFeeForMessage",
  "getMinimumBalanceForRentExemption",
  "getRecentPrioritizationFees",
  "getBlockHeight",
  "getEpochInfo",
  "getSlot",
  "getVersion",
  "getGenesisHash",
  "getHealth",
  "isBlockhashValid",
]);

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
} as const;

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}

function jsonRpcError(
  id: unknown,
  code: number,
  message: string,
  status = 400
): Response {
  return Response.json(
    { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
    { status, headers: JSON_HEADERS }
  );
}

function isJsonRpcRequest(value: unknown): value is JsonRpcRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.jsonrpc === "2.0" && typeof candidate.method === "string";
}

/** Blocks cross-site browser abuse while allowing same-origin pages and server/curl callers. */
function isAllowedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }

  const requestHost =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host") ||
    request.nextUrl.host;
  if (originHost === requestHost) return true;

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (appUrl) {
    try {
      if (new URL(appUrl).host === originHost) return true;
    } catch {
      // ignore malformed app URL
    }
  }
  return false;
}

export async function POST(request: NextRequest): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return jsonRpcError(null, -32600, "Cross-origin RPC requests are not allowed.", 403);
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return jsonRpcError(null, -32600, "RPC request body is too large.", 413);
  }

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return jsonRpcError(null, -32600, "RPC request body is too large.", 413);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return jsonRpcError(null, -32700, "Parse error: body must be JSON-RPC 2.0.");
  }

  const items = Array.isArray(parsed) ? parsed : [parsed];
  if (items.length === 0 || items.length > MAX_BATCH_SIZE) {
    return jsonRpcError(
      null,
      -32600,
      `Batch must contain between 1 and ${MAX_BATCH_SIZE} requests.`
    );
  }

  for (const item of items) {
    if (!isJsonRpcRequest(item)) {
      return jsonRpcError(null, -32600, "Invalid JSON-RPC 2.0 request.");
    }
    if (!ALLOWED_METHODS.has(item.method)) {
      return jsonRpcError(
        item.id,
        -32601,
        `Method "${item.method}" is not available through the Sunwrap RPC proxy.`
      );
    }
  }

  const result = await forwardSolanaJsonRpc(JSON.stringify(parsed));

  return new Response(result.body, {
    status: result.status,
    headers: {
      ...JSON_HEADERS,
      "X-Sunwrap-Rpc-Upstream": result.upstreamLabel,
      "X-Sunwrap-Rpc-Failover": result.failedOver ? "1" : "0",
    },
  });
}
