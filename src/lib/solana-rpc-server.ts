/**
 * SERVER-ONLY Solana JSON-RPC upstream failover.
 *
 * Never import this module from client components: it reads private RPC env vars
 * (`SOLANA_RPC_URL`, `HELIUS_API_KEY`, `NEXT_PUBLIC_SOLANA_RPC_URL`) and must stay
 * out of browser bundles so API keys never ship to the client.
 *
 * Why this exists: Solana's public `api.mainnet-beta.solana.com` rejects browser
 * requests (any request carrying an `Origin` header) with HTTP 403 "Access forbidden",
 * and public RPCs routinely rate-limit (429). Server-to-server calls carry no `Origin`
 * header, and we transparently fail over across a resilient upstream chain.
 */
import { Connection, type Commitment } from "@solana/web3.js";
import { PUBLIC_SOLANA_RPC_FALLBACKS, SOLANA_RPC_PROXY_PATH } from "./solana-tx";

export interface SolanaRpcUpstream {
  /** Safe, secret-free label (used in logs/headers instead of the raw URL). */
  label: string;
  url: string;
}

export interface UpstreamRpcResult {
  status: number;
  body: string;
  upstreamLabel: string;
  failedOver: boolean;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** HTTP statuses that should transparently fall through to the next upstream. */
const FAILOVER_HTTP_STATUSES = new Set([401, 403, 408, 425, 429]);

/** JSON-RPC error codes that mean "this upstream can't serve you right now". */
const FAILOVER_RPC_ERROR_CODES = new Set([403, 429, -32005, -32429]);

const FAILOVER_RPC_MESSAGE_RE =
  /rate.?limit|too many requests|access forbidden|forbidden|unauthori[sz]ed|api key|node is (unhealthy|behind)|upgrade to paid/i;

const DEFAULT_UPSTREAM_TIMEOUT_MS = 10_000;

function stripQuotes(value: string): string {
  return value.trim().replace(/^["']|["']$/g, "").trim();
}

/**
 * Normalizes a configured RPC value:
 * - full `http(s)://` URL → used as-is (unless it points back at our own proxy route),
 * - bare Helius API key (UUID) → `https://mainnet.helius-rpc.com/?api-key=<key>`,
 * - anything else (empty, relative `/api/...`) → ignored.
 */
function resolveConfiguredRpc(raw: string | undefined): string | null {
  if (!raw) return null;
  const value = stripQuotes(raw);
  if (!value) return null;

  if (/^https?:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      if (parsed.pathname.startsWith(SOLANA_RPC_PROXY_PATH)) return null;
      return value;
    } catch {
      return null;
    }
  }

  if (UUID_RE.test(value)) {
    return `https://mainnet.helius-rpc.com/?api-key=${value}`;
  }

  return null;
}

function labelForPublicUrl(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "public";
  }
}

/**
 * Ordered, de-duplicated upstream chain:
 * 1. `SOLANA_RPC_URL` / `HELIUS_API_KEY` / `NEXT_PUBLIC_SOLANA_RPC_URL` (private/paid first),
 * 2. `solana-rpc.publicnode.com` (fastest public RPC verified from this host),
 * 3. `api.mainnet-beta.solana.com` (last resort; fine server-side, 403s in browsers).
 */
export function getServerSolanaRpcUpstreams(): SolanaRpcUpstream[] {
  const upstreams: SolanaRpcUpstream[] = [];
  const seen = new Set<string>();

  const push = (label: string, url: string | null) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    upstreams.push({ label, url });
  };

  push("configured", resolveConfiguredRpc(process.env.SOLANA_RPC_URL));
  push("configured-helius", resolveConfiguredRpc(process.env.HELIUS_API_KEY));
  push("configured-public", resolveConfiguredRpc(process.env.NEXT_PUBLIC_SOLANA_RPC_URL));

  for (const url of PUBLIC_SOLANA_RPC_FALLBACKS) {
    push(labelForPublicUrl(url), url);
  }

  return upstreams;
}

interface JsonRpcErrorShape {
  error?: { code?: unknown; message?: unknown } | null;
}

function jsonRpcItemNeedsFailover(item: unknown): boolean {
  if (!item || typeof item !== "object") return false;
  const err = (item as JsonRpcErrorShape).error;
  if (!err || typeof err !== "object") return false;
  const code = typeof err.code === "number" ? err.code : Number(err.code);
  if (Number.isFinite(code) && FAILOVER_RPC_ERROR_CODES.has(code)) return true;
  const message = typeof err.message === "string" ? err.message : "";
  return FAILOVER_RPC_MESSAGE_RE.test(message);
}

/** True when a 2xx/4xx JSON body still signals an upstream-side block/rate-limit. */
function bodyNeedsFailover(bodyText: string): boolean {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    return Array.isArray(parsed)
      ? parsed.some(jsonRpcItemNeedsFailover)
      : jsonRpcItemNeedsFailover(parsed);
  } catch {
    // Non-JSON body (HTML error page, proxy banner) → upstream is unhealthy.
    return true;
  }
}

function buildAllUpstreamsFailedBody(requestBody: string): string {
  const error = {
    code: -32005,
    message:
      "Solana network is busy right now (all RPC upstreams are rate-limited or unreachable). Please try again in a few seconds.",
  };
  try {
    const parsed: unknown = JSON.parse(requestBody);
    if (Array.isArray(parsed)) {
      return JSON.stringify(
        parsed.map((item) => ({
          jsonrpc: "2.0",
          id: (item as { id?: unknown })?.id ?? null,
          error,
        }))
      );
    }
    return JSON.stringify({
      jsonrpc: "2.0",
      id: (parsed as { id?: unknown })?.id ?? null,
      error,
    });
  } catch {
    return JSON.stringify({ jsonrpc: "2.0", id: null, error });
  }
}

/**
 * POSTs a raw JSON-RPC body (single or batch) to each upstream in order until one
 * answers cleanly. Fails over on network errors, timeouts, HTTP 401/403/408/429/5xx,
 * non-JSON bodies, and JSON-RPC 403 / 429 / -32005 / rate-limit errors.
 *
 * Legitimate JSON-RPC errors (invalid params, simulation failures, etc.) are returned
 * as-is from the first healthy upstream.
 */
export async function forwardSolanaJsonRpc(
  requestBody: string,
  {
    timeoutMs = DEFAULT_UPSTREAM_TIMEOUT_MS,
    upstreams = getServerSolanaRpcUpstreams(),
  }: { timeoutMs?: number; upstreams?: SolanaRpcUpstream[] } = {}
): Promise<UpstreamRpcResult> {
  let lastFailure: UpstreamRpcResult | null = null;

  for (let index = 0; index < upstreams.length; index += 1) {
    const upstream = upstreams[index];
    try {
      const res = await fetch(upstream.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: requestBody,
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const bodyText = await res.text();

      const httpFailover =
        FAILOVER_HTTP_STATUSES.has(res.status) || res.status >= 500;
      if (!httpFailover && !bodyNeedsFailover(bodyText)) {
        return {
          status: res.status,
          body: bodyText,
          upstreamLabel: upstream.label,
          failedOver: index > 0,
        };
      }

      lastFailure = {
        status: res.status,
        body: bodyText,
        upstreamLabel: upstream.label,
        failedOver: index > 0,
      };
    } catch {
      // Network error / timeout → try next upstream.
    }
  }

  return {
    status: 503,
    body: buildAllUpstreamsFailedBody(requestBody),
    upstreamLabel: lastFailure?.upstreamLabel ?? "none",
    failedOver: true,
  };
}

function requestBodyToString(body: BodyInit | null | undefined): string {
  if (typeof body === "string") return body;
  if (body instanceof Uint8Array) return new TextDecoder().decode(body);
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(body));
  return body == null ? "" : String(body);
}

/**
 * `fetch`-compatible function for `@solana/web3.js` `Connection` that ignores the
 * nominal endpoint and routes every JSON-RPC call through the failover chain.
 */
export const failoverSolanaFetch: typeof globalThis.fetch = async (
  _input,
  init
) => {
  const result = await forwardSolanaJsonRpc(requestBodyToString(init?.body));
  return new Response(result.body, {
    status: result.status,
    headers: { "Content-Type": "application/json" },
  });
};

/**
 * Server-side `Connection` with automatic upstream failover (no browser `Origin`
 * header, so Solana public RPCs never 403 us; 429s roll over to the next upstream).
 */
export function createServerSolanaConnection(
  commitment: Commitment = "confirmed"
): Connection {
  const [primary] = getServerSolanaRpcUpstreams();
  return new Connection(primary?.url ?? PUBLIC_SOLANA_RPC_FALLBACKS[0], {
    commitment,
    disableRetryOnRateLimit: true,
    fetch: failoverSolanaFetch,
  });
}
