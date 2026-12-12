/**
 * URL normalization and protocol candidate derivation for WWAW, A2A, and NLWeb/MCP.
 */

export const PROTOCOLS = Object.freeze({
  WWAW: "wwaw",
  A2A: "a2a",
  NLWEB: "nlweb",
  MCP: "mcp",
});

/**
 * Parse and validate an HTTP(S) URL.
 *
 * @param {string} rawUrl - User- or agent-supplied URL.
 * @returns {URL} Parsed URL object.
 * @throws {Error} When the URL is invalid or uses a non-HTTP(S) scheme.
 */
export function parseHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error("A non-empty http(s) URL is required.");
  }
  const url = new URL(rawUrl.trim());
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`Unsupported URL scheme "${url.protocol}". Only http and https are allowed.`);
  }
  return url;
}

/**
 * Derive the base folder URL and optional WWAW network name from a target URL.
 * Matches WWAW spec §3.2:
 * - `https://site.example/` -> base `https://site.example/`, networkName null
 * - `https://site.example/agents/transit` -> base `https://site.example/agents/`, networkName `transit`
 * - `https://site.example/agent-manifest.json` -> base `https://site.example/`, networkName null
 *
 * @param {string} rawUrl - Target site or network URL.
 * @returns {{ url: URL, origin: string, baseUrl: string, networkName: string | null, isNetworkJson: boolean, isManifest: boolean }}
 */
export function resolveTargetParts(rawUrl) {
  const url = parseHttpUrl(rawUrl);
  const path = url.pathname;
  const isManifest = path.endsWith("/agent-manifest.json");
  const isNetworkJson = path.endsWith(".network.json");

  let basePath = path;
  let networkName = null;

  if (isManifest) {
    basePath = path.slice(0, -"agent-manifest.json".length);
  } else if (isNetworkJson) {
    const lastSlash = path.lastIndexOf("/");
    basePath = path.slice(0, lastSlash + 1);
    const filename = path.slice(lastSlash + 1);
    networkName = decodeURIComponent(filename.slice(0, -".network.json".length));
  } else if (path.endsWith("/index.html")) {
    basePath = path.slice(0, -"index.html".length);
  } else if (!path.endsWith("/")) {
    const lastSlash = path.lastIndexOf("/");
    const tail = path.slice(lastSlash + 1);
    // Treat single trailing segment without file extension as a WWAW network name
    if (tail && !tail.includes(".")) {
      basePath = path.slice(0, lastSlash + 1);
      networkName = decodeURIComponent(tail);
    } else {
      basePath = path.slice(0, lastSlash + 1);
    }
  }

  const baseUrl = `${url.origin}${basePath}`;
  return {
    url,
    origin: url.origin,
    baseUrl,
    networkName,
    isNetworkJson,
    isManifest,
  };
}

/**
 * Compute candidate discovery endpoints for WWAW, A2A, and NLWeb/MCP.
 *
 * @param {string} rawUrl - Site root, subpath, or network URL.
 * @returns {object} Candidate URLs grouped by protocol.
 */
export function buildCandidateEndpoints(rawUrl) {
  const parts = resolveTargetParts(rawUrl);
  const { url, origin, baseUrl, networkName, isNetworkJson } = parts;

  const wwawManifest = `${baseUrl}agent-manifest.json`;
  const wwawRootManifest = `${origin}/agent-manifest.json`;
  const wwawCandidates = wwawManifest === wwawRootManifest
    ? [wwawManifest]
    : [wwawManifest, wwawRootManifest];

  const a2aCandidates = [];
  if (url.pathname.endsWith("/agent-card.json") || url.pathname.endsWith("/agent.json")) {
    a2aCandidates.push(url.href);
  }
  a2aCandidates.push(
    `${baseUrl}.well-known/agent-card.json`,
    `${origin}/.well-known/agent-card.json`,
    `${origin}/.well-known/agent.json`,
  );

  const nlwebCandidates = {
    mcpEndpoints: Array.from(new Set([
      `${baseUrl}mcp`,
      `${origin}/mcp`,
    ])),
    agentMcpJson: `${baseUrl}agent-mcp.json`,
    htmlPage: url.pathname.endsWith(".json") ? baseUrl : url.href,
  };

  return {
    parts,
    wwaw: {
      manifests: wwawCandidates,
      explicitNetworkJson: isNetworkJson ? url.href : null,
      networkName,
    },
    a2a: {
      cards: Array.from(new Set(a2aCandidates)),
    },
    nlweb: nlwebCandidates,
  };
}

/**
 * Fetch JSON with an explicit timeout and clean diagnostics.
 * Never attaches credentials so public discovery stays compliant with WWAW spec §3.4.
 *
 * @param {string} url - Resource URL.
 * @param {object} [options]
 * @param {number} [options.timeoutMs=8000] - Abort timeout in milliseconds.
 * @param {typeof fetch} [options.fetchImpl=globalThis.fetch] - Custom fetch implementation.
 * @param {Record<string, string>} [options.headers] - Additional request headers.
 * @returns {Promise<{ ok: boolean, status: number, url: string, redirected: boolean, corsExposed: boolean, data: any, rawText: string, error?: string }>}
 */
export async function fetchPublicJson(url, options = {}) {
  const { timeoutMs = 8000, fetchImpl = globalThis.fetch, headers = {} } = options;
  if (typeof fetchImpl !== "function") {
    throw new Error("No fetch implementation available.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      headers: { Accept: "application/json, text/plain;q=0.9", ...headers },
      signal: controller.signal,
    });
    const rawText = await response.text();
    const acao = response.headers?.get?.("access-control-allow-origin") ?? null;
    // In browsers, Access-Control-Allow-Origin is hidden from JS unless explicitly exposed,
    // so a successful cross-origin mode:"cors" fetch itself proves CORS is permitted.
    const isBrowserCrossOrigin =
      typeof globalThis.window !== "undefined" &&
      new URL(response.url || url).origin !== globalThis.window.location?.origin;
    const corsExposed = acao === "*" || Boolean(acao) || (response.type === "cors") || isBrowserCrossOrigin;
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        url: response.url || url,
        redirected: Boolean(response.redirected),
        corsExposed,
        data: null,
        rawText,
        error: `HTTP ${response.status}`,
      };
    }
    try {
      const data = JSON.parse(rawText);
      return {
        ok: true,
        status: response.status,
        url: response.url || url,
        redirected: Boolean(response.redirected),
        corsExposed,
        data,
        rawText,
      };
    } catch (parseErr) {
      return {
        ok: false,
        status: response.status,
        url: response.url || url,
        redirected: Boolean(response.redirected),
        corsExposed,
        data: null,
        rawText,
        error: `Invalid JSON: ${parseErr.message}`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      url,
      redirected: false,
      corsExposed: false,
      data: null,
      rawText: "",
      error: err?.name === "AbortError" ? `Timed out after ${timeoutMs}ms` : (err?.message || "Network or CORS error"),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch public text/HTML with an explicit timeout and no credentials.
 *
 * @param {string} url - Resource URL.
 * @param {object} [options]
 * @returns {Promise<{ ok: boolean, status: number, url: string, redirected: boolean, rawText: string, error?: string }>}
 */
export async function fetchPublicText(url, options = {}) {
  const { timeoutMs = 8000, fetchImpl = globalThis.fetch, headers = {} } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      mode: "cors",
      credentials: "omit",
      headers,
      signal: controller.signal,
    });
    const rawText = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        url: response.url || url,
        redirected: Boolean(response.redirected),
        rawText,
        error: `HTTP ${response.status}`,
      };
    }
    return {
      ok: true,
      status: response.status,
      url: response.url || url,
      redirected: Boolean(response.redirected),
      rawText,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      url,
      redirected: false,
      rawText: "",
      error: err?.name === "AbortError" ? `Timed out after ${timeoutMs}ms` : (err?.message || "Network or CORS error"),
    };
  } finally {
    clearTimeout(timer);
  }
}
