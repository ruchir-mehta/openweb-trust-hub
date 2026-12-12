/**
 * Multi-protocol discovery and capability search across WWAW, A2A, and NLWeb/MCP.
 */

import {
  PROTOCOLS,
  buildCandidateEndpoints,
  fetchPublicJson,
  fetchPublicText,
  parseHttpUrl,
} from "./protocols.js";
import {
  normalizeA2aAgent,
  normalizeNlwebAgent,
  normalizeWwawAgent,
} from "./adapters.js";

/**
 * Probe an arbitrary website or agent URL and resolve WWAW, A2A, and/or NLWeb/MCP descriptors.
 *
 * @param {string} targetUrl - Site URL, manifest URL, or WWAW network URL.
 * @param {object} [options]
 * @param {Array<string>} [options.protocols] - Subset of ["wwaw", "a2a", "nlweb"].
 * @param {number} [options.timeoutMs=8000] - Per-request timeout in ms.
 * @param {typeof fetch} [options.fetchImpl] - Custom fetch implementation.
 * @returns {Promise<{ targetUrl: string, primary: object | null, records: Array<object>, probes: Array<object>, errors: Array<string> }>}
 */
export async function probeAgentEndpoint(targetUrl, options = {}) {
  const {
    protocols = [PROTOCOLS.WWAW, PROTOCOLS.A2A, PROTOCOLS.NLWEB],
    timeoutMs = 8000,
    fetchImpl = globalThis.fetch,
  } = options;

  parseHttpUrl(targetUrl);
  const candidates = buildCandidateEndpoints(targetUrl);
  const probes = [];
  const records = [];
  const errors = [];

  if (protocols.includes(PROTOCOLS.WWAW)) {
    const wwawResult = await probeWwaw(candidates, { timeoutMs, fetchImpl });
    probes.push(...wwawResult.probes);
    if (wwawResult.record) records.push(wwawResult.record);
    errors.push(...wwawResult.errors);
  }

  if (protocols.includes(PROTOCOLS.A2A)) {
    const a2aResult = await probeA2a(candidates, { timeoutMs, fetchImpl });
    probes.push(...a2aResult.probes);
    if (a2aResult.record) records.push(a2aResult.record);
    errors.push(...a2aResult.errors);
  }

  if (protocols.includes(PROTOCOLS.NLWEB)) {
    const nlwebResult = await probeNlweb(candidates, { timeoutMs, fetchImpl });
    probes.push(...nlwebResult.probes);
    if (nlwebResult.record) records.push(nlwebResult.record);
    errors.push(...nlwebResult.errors);
  }

  return {
    targetUrl,
    primary: records[0] || null,
    records,
    probes,
    errors,
  };
}

/**
 * Probe WWAW artifacts (`agent-manifest.json`, `<network>.network.json`, `links.json`, `bridge/agent-manifest.json`).
 *
 * @param {object} candidates
 * @param {object} fetchOpts
 */
async function probeWwaw(candidates, fetchOpts) {
  const probes = [];
  const errors = [];

  let manifestRes = null;
  let manifestUrl = null;
  let baseUrl = candidates.parts.baseUrl;

  for (const url of candidates.wwaw.manifests) {
    const res = await fetchPublicJson(url, fetchOpts);
    probes.push({
      protocol: PROTOCOLS.WWAW,
      artifact: "agent-manifest.json",
      url,
      ok: res.ok,
      status: res.status,
      corsExposed: res.corsExposed,
      redirected: res.redirected,
      error: res.error || null,
    });
    if (res.ok && res.data && Array.isArray(res.data.networks)) {
      manifestRes = res;
      manifestUrl = url;
      baseUrl = url.slice(0, -"agent-manifest.json".length);
      break;
    }
  }

  if (!manifestRes) {
    return { record: null, probes, errors };
  }

  const manifest = manifestRes.data;
  const requestedName = candidates.wwaw.networkName;
  const selectedEntry = requestedName
    ? manifest.networks.find((n) => n?.name === requestedName) || null
    : manifest.networks[0] || null;

  if (requestedName && !selectedEntry) {
    errors.push(`Requested WWAW network "${requestedName}" not found in ${manifestUrl}.`);
  }

  let network = null;
  let networkUrl = candidates.wwaw.explicitNetworkJson;
  if (!networkUrl && selectedEntry?.hocon) {
    networkUrl = new URL(selectedEntry.hocon, baseUrl).href;
  }

  let networkRawText = "";
  if (networkUrl) {
    const netRes = await fetchPublicJson(networkUrl, fetchOpts);
    networkRawText = netRes.rawText || "";
    probes.push({
      protocol: PROTOCOLS.WWAW,
      artifact: "network.json",
      url: networkUrl,
      ok: netRes.ok,
      status: netRes.status,
      corsExposed: netRes.corsExposed,
      redirected: netRes.redirected,
      error: netRes.error || null,
    });
    if (netRes.ok) {
      network = netRes.data;
    } else {
      errors.push(`Failed to fetch network definition at ${networkUrl}: ${netRes.error}`);
    }
  }

  let links = null;
  const linksUrl = `${baseUrl}links.json`;
  const linksRes = await fetchPublicJson(linksUrl, fetchOpts);
  probes.push({
    protocol: PROTOCOLS.WWAW,
    artifact: "links.json",
    url: linksUrl,
    ok: linksRes.ok,
    status: linksRes.status,
    corsExposed: linksRes.corsExposed,
    redirected: linksRes.redirected,
    error: linksRes.error || null,
  });
  if (linksRes.ok) links = linksRes.data;

  let bridgeManifest = null;
  if (manifest.actions?.bridge) {
    const bridgePageUrl = new URL(manifest.actions.bridge, baseUrl).href;
    const bridgeBase = bridgePageUrl.slice(0, bridgePageUrl.lastIndexOf("/") + 1);
    const bridgeManifestUrl = `${bridgeBase}agent-manifest.json`;
    const bridgeRes = await fetchPublicJson(bridgeManifestUrl, fetchOpts);
    probes.push({
      protocol: PROTOCOLS.WWAW,
      artifact: "bridge/agent-manifest.json",
      url: bridgeManifestUrl,
      ok: bridgeRes.ok,
      status: bridgeRes.status,
      corsExposed: bridgeRes.corsExposed,
      redirected: bridgeRes.redirected,
      error: bridgeRes.error || null,
    });
    if (bridgeRes.ok) bridgeManifest = bridgeRes.data;
  }

  const record = normalizeWwawAgent({
    baseUrl,
    manifestUrl,
    manifest,
    network,
    networkUrl,
    selectedEntry,
    links,
    bridgeManifest,
  });
  record._rawStrings = {
    manifestText: manifestRes.rawText,
    networkText: networkRawText,
  };

  return { record, probes, errors };
}

/**
 * Probe A2A Agent Card endpoints (`/.well-known/agent-card.json` and `/.well-known/agent.json`).
 *
 * @param {object} candidates
 * @param {object} fetchOpts
 */
async function probeA2a(candidates, fetchOpts) {
  const probes = [];
  const errors = [];

  for (const cardUrl of candidates.a2a.cards) {
    const res = await fetchPublicJson(cardUrl, fetchOpts);
    const looksLikeA2a = Boolean(
      res.ok &&
      res.data &&
      typeof res.data === "object" &&
      (Array.isArray(res.data.skills) || res.data.capabilities || typeof res.data.url === "string")
    );
    probes.push({
      protocol: PROTOCOLS.A2A,
      artifact: "agent-card.json",
      url: cardUrl,
      ok: looksLikeA2a,
      status: res.status,
      corsExposed: res.corsExposed,
      redirected: res.redirected,
      error: res.error || (!looksLikeA2a && res.ok ? "JSON does not match A2A AgentCard shape" : null),
    });

    if (looksLikeA2a) {
      const record = normalizeA2aAgent({ cardUrl, card: res.data });
      record._rawStrings = { manifestText: res.rawText, networkText: "" };
      return { record, probes, errors };
    }
  }

  return { record: null, probes, errors };
}

/**
 * Probe NLWeb / Streamable HTTP MCP (`/mcp` JSON-RPC `tools/list`) and Schema.org JSON-LD.
 *
 * @param {object} candidates
 * @param {object} fetchOpts
 */
async function probeNlweb(candidates, fetchOpts) {
  const probes = [];
  const errors = [];
  const { timeoutMs = 8000, fetchImpl = globalThis.fetch } = fetchOpts;

  let mcpUrl = null;
  let mcpTools = [];
  let serverInfo = null;

  for (const candidateMcp of candidates.nlweb.mcpEndpoints) {
    const mcpResult = await probeMcpEndpoint(candidateMcp, { timeoutMs, fetchImpl });
    probes.push({
      protocol: PROTOCOLS.NLWEB,
      artifact: "mcp",
      url: candidateMcp,
      ok: mcpResult.ok,
      status: mcpResult.status,
      corsExposed: mcpResult.corsExposed,
      redirected: false,
      error: mcpResult.error || null,
    });
    if (mcpResult.ok) {
      mcpUrl = candidateMcp;
      mcpTools = mcpResult.tools;
      serverInfo = mcpResult.serverInfo;
      break;
    }
  }

  let schemaOrg = [];
  let pageTitle = null;
  const htmlRes = await fetchPublicText(candidates.nlweb.htmlPage, {
    timeoutMs,
    fetchImpl,
    headers: { Accept: "text/html,application/xhtml+xml;q=0.9" },
  });
  if (htmlRes.ok && htmlRes.rawText) {
    const extracted = extractSchemaOrgFromHtml(htmlRes.rawText);
    schemaOrg = extracted.schemaOrg;
    pageTitle = extracted.title;
  }

  if (!mcpUrl && schemaOrg.length === 0) {
    return { record: null, probes, errors };
  }

  const record = normalizeNlwebAgent({
    siteUrl: candidates.parts.url.href,
    mcpUrl,
    mcpTools,
    serverInfo,
    schemaOrg,
    pageTitle,
  });
  record._rawStrings = {
    manifestText: JSON.stringify({ serverInfo, mcpTools, schemaOrg }),
    networkText: "",
  };

  return { record, probes, errors };
}

/**
 * Send JSON-RPC 2.0 `tools/list` (and optional `initialize`) to an MCP/NLWeb endpoint.
 *
 * @param {string} mcpUrl
 * @param {object} [options]
 * @returns {Promise<{ ok: boolean, status: number, corsExposed: boolean, tools: Array<object>, serverInfo: object | null, error?: string }>}
 */
export async function probeMcpEndpoint(mcpUrl, options = {}) {
  const { timeoutMs = 8000, fetchImpl = globalThis.fetch } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);

  try {
    const response = await fetchImpl(mcpUrl, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "openweb-discovery-1",
        method: "tools/list",
        params: {},
      }),
      signal: controller.signal,
    });
    const acao = response.headers?.get?.("access-control-allow-origin") ?? null;
    const isBrowserCrossOrigin =
      typeof globalThis.window !== "undefined" &&
      new URL(response.url || mcpUrl).origin !== globalThis.window.location?.origin;
    const corsExposed = acao === "*" || Boolean(acao) || response.type === "cors" || isBrowserCrossOrigin;
    const text = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        corsExposed,
        tools: [],
        serverInfo: null,
        error: `HTTP ${response.status}`,
      };
    }

    const parsed = parseJsonOrSse(text);
    const tools = parsed?.result?.tools;
    if (!Array.isArray(tools)) {
      return {
        ok: false,
        status: response.status,
        corsExposed,
        tools: [],
        serverInfo: null,
        error: parsed?.error?.message || "Response did not include result.tools array",
      };
    }

    return {
      ok: true,
      status: response.status,
      corsExposed,
      tools,
      serverInfo: parsed?.result?.serverInfo || null,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      corsExposed: false,
      tools: [],
      serverInfo: null,
      error: err?.name === "AbortError" ? `Timed out after ${timeoutMs}ms` : (err?.message || "MCP probe failed"),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parse either plain JSON or `data: {...}` SSE lines returned by Streamable HTTP MCP servers.
 *
 * @param {string} text
 * @returns {any}
 */
function parseJsonOrSse(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter((payload) => payload && payload !== "[DONE]");
  for (let i = dataLines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(dataLines[i]);
    } catch {
      // Keep scanning
    }
  }
  return null;
}

/**
 * Extract Schema.org JSON-LD blocks and `<title>` from raw HTML without executing scripts.
 *
 * @param {string} html
 * @returns {{ title: string | null, schemaOrg: Array<object> }}
 */
export function extractSchemaOrgFromHtml(html) {
  const titleMatch = String(html).match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : null;
  const schemaOrg = [];
  const regex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (Array.isArray(parsed)) {
        schemaOrg.push(...parsed);
      } else if (parsed && typeof parsed === "object") {
        schemaOrg.push(parsed);
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return { title, schemaOrg };
}

/**
 * In-memory / JSON-backed Discovery Directory that ranks normalized agent records
 * across WWAW, A2A, and NLWeb/MCP by query relevance and optional trust verdict.
 */
export class AgentDirectory {
  /**
   * @param {Array<object>} [initialRecords]
   */
  constructor(initialRecords = []) {
    this.records = new Map();
    for (const rec of initialRecords) {
      if (rec?.id) this.records.set(rec.id, rec);
    }
  }

  /**
   * Add or update a normalized UnifiedAgentRecord (optionally paired with a trust report).
   *
   * @param {object} record
   * @param {object | null} [trustReport]
   */
  upsert(record, trustReport = null) {
    if (!record?.id) throw new Error("Agent record must include a non-empty id.");
    this.records.set(record.id, {
      ...record,
      trust: trustReport || record.trust || null,
    });
  }

  /**
   * Probe a live URL and add all discovered protocol records into the directory.
   *
   * @param {string} url
   * @param {object} [options]
   */
  async registerFromUrl(url, options = {}) {
    const probe = await probeAgentEndpoint(url, options);
    for (const rec of probe.records) {
      this.upsert(rec);
    }
    return probe;
  }

  /**
   * Search indexed agents by keyword/capability/protocol/trust status.
   *
   * @param {object} [filters]
   * @param {string} [filters.query=""]
   * @param {Array<string>} [filters.protocols]
   * @param {boolean} [filters.excludeBlocked=false]
   * @param {number} [filters.limit=20]
   * @returns {Array<object>} Ranked matching agent records with `matchScore`.
   */
  search(filters = {}) {
    const {
      query = "",
      protocols = null,
      excludeBlocked = false,
      limit = 20,
    } = filters;

    const terms = String(query || "")
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const results = [];
    for (const rec of this.records.values()) {
      if (Array.isArray(protocols) && protocols.length > 0 && !protocols.includes(rec.protocol)) {
        continue;
      }
      if (excludeBlocked && rec.trust?.verdict === "BLOCK") {
        continue;
      }

      const score = scoreRecord(rec, terms);
      if (terms.length > 0 && score <= 0) {
        continue;
      }
      results.push({ ...rec, matchScore: score });
    }

    results.sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      const aTrust = a.trust?.score ?? 50;
      const bTrust = b.trust?.score ?? 50;
      return bTrust - aTrust;
    });

    return results.slice(0, limit);
  }
}

/**
 * Deterministic token-matching score across name, brand, description, tags, and capabilities.
 *
 * @param {object} rec
 * @param {Array<string>} terms
 * @returns {number}
 */
function scoreRecord(rec, terms) {
  if (terms.length === 0) return 1;
  const hay = {
    name: `${rec.name || ""} ${rec.brand || ""}`.toLowerCase(),
    desc: `${rec.description || ""}`.toLowerCase(),
    tags: (rec.tags || []).join(" ").toLowerCase(),
    caps: (rec.capabilities || []).map((c) => `${c.name} ${c.description}`).join(" ").toLowerCase(),
  };

  let score = 0;
  for (const term of terms) {
    let matched = false;
    if (hay.name.includes(term)) { score += 5; matched = true; }
    if (hay.tags.includes(term)) { score += 4; matched = true; }
    if (hay.caps.includes(term)) { score += 3; matched = true; }
    if (hay.desc.includes(term)) { score += 2; matched = true; }
    if (!matched) return 0;
  }
  return score;
}
