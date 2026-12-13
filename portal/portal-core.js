/**
 * Pure, DOM-free core logic shared by the Portal UI, site-actions.js, and bridge/bridge-actions.js.
 * Safe to import in the hidden bridge iframe or Node.js tests.
 */

import {
  PROTOCOLS,
  AgentDirectory,
  probeAgentEndpoint,
  verifyAgentTrust,
  a2aCardToWwawAdapter,
  nlwebToWwawAdapter,
  wwawToA2aCard,
} from "./lib/openweb-trust/index.js";

/**
 * Curated seed records representing real Open Agentic Web endpoints and cross-protocol examples.
 * Live probing enriches and verifies these at runtime when clicked or audited.
 */
export const SEED_AGENTS = [
  {
    id: "https://worldwideagenticweb.org/worldwide_agentic_web_widget",
    protocol: PROTOCOLS.WWAW,
    name: "worldwide_agentic_web_widget",
    brand: "The Open Agentic Web Challenge",
    description: "Answers questions about the Open Agentic Web specification and how to participate in the challenge.",
    tags: ["wwaw", "spec", "hackathon"],
    origin: "https://worldwideagenticweb.org",
    baseUrl: "https://worldwideagenticweb.org/",
    manifestUrl: "https://worldwideagenticweb.org/agent-manifest.json",
    networkUrl: "https://worldwideagenticweb.org/wp-content/plugins/wwaw-agent-widget/assets/worldwide_agentic_web_widget/v1.0.9/worldwide_agentic_web_widget.network.json",
    capabilities: [
      { name: "wwaw_guide", description: "Answers questions about WWAW MVP Profile 0.3 and the Devpost challenge.", kind: "front_agent" },
    ],
    trust: { verdict: "ALLOW", score: 92, sha256: null, seeded: true },
  },
  {
    id: "https://agent-atlas-phi.vercel.app/agent_atlas",
    protocol: PROTOCOLS.WWAW,
    name: "agent_atlas",
    brand: "Agent Atlas",
    description: "Directory and conformance checker for the Open Agentic Web; also exposes an MCP endpoint.",
    tags: ["directory", "conformance", "mcp"],
    origin: "https://agent-atlas-phi.vercel.app",
    baseUrl: "https://agent-atlas-phi.vercel.app/",
    manifestUrl: "https://agent-atlas-phi.vercel.app/agent-manifest.json",
    networkUrl: "https://agent-atlas-phi.vercel.app/agent_atlas",
    capabilities: [
      { name: "agent_atlas", description: "Search agentic websites and check spec conformance.", kind: "front_agent" },
    ],
    trust: { verdict: "ALLOW", score: 90, sha256: null, seeded: true },
  },
  {
    id: "https://pricing-beacon-hub.github.io/pricing_beacon",
    protocol: PROTOCOLS.WWAW,
    name: "pricing_beacon",
    brand: "Pricing Beacon",
    description: "Public SHA-256 verifiable Cloud compute rate-card registry and OpenRouter AI model price search with Streamable HTTP MCP.",
    tags: ["pricing", "cloud", "llm", "mcp", "sha256"],
    origin: "https://pricing-beacon-hub.github.io",
    baseUrl: "https://pricing-beacon-hub.github.io/",
    manifestUrl: "https://pricing-beacon-hub.github.io/agent-manifest.json",
    networkUrl: "https://pricing-beacon-hub.github.io/pricing_beacon.network.json",
    capabilities: [
      { name: "list_providers", description: "List cloud compute rate card providers.", kind: "action" },
      { name: "search_live_models", description: "Search live LLM pricing across providers.", kind: "action" },
    ],
    trust: { verdict: "ALLOW", score: 94, sha256: null, seeded: true },
  },
  {
    id: "https://flightrights-desk.bedir-ai.workers.dev/flightrights_desk",
    protocol: PROTOCOLS.WWAW,
    name: "flightrights_desk",
    brand: "FlightRights Desk",
    description: "Calculates air passenger compensation across EU261, UK261, US DOT, and Montreal Convention; callable via bridge and /mcp.",
    tags: ["travel", "aviation", "legal", "mcp"],
    origin: "https://flightrights-desk.bedir-ai.workers.dev",
    baseUrl: "https://flightrights-desk.bedir-ai.workers.dev/",
    manifestUrl: "https://flightrights-desk.bedir-ai.workers.dev/agent-manifest.json",
    networkUrl: "https://flightrights-desk.bedir-ai.workers.dev/flightrights_desk.network.json",
    capabilities: [
      { name: "calculate_flight_compensation", description: "Compute statutory passenger compensation.", kind: "action" },
    ],
    trust: { verdict: "ALLOW", score: 91, sha256: null, seeded: true },
  },
  {
    id: "https://petri-agents.vercel.app/petri",
    protocol: PROTOCOLS.WWAW,
    name: "petri",
    brand: "Petri",
    description: "Audits agentic websites for prompt injection and small-model fit; publishes WebMCP and an A2A Agent Card.",
    tags: ["security", "audit", "a2a", "webmcp"],
    origin: "https://petri-agents.vercel.app",
    baseUrl: "https://petri-agents.vercel.app/",
    manifestUrl: "https://petri-agents.vercel.app/agent-manifest.json",
    networkUrl: "https://petri-agents.vercel.app/petri.network.json",
    capabilities: [
      { name: "audit_site", description: "Audit an agentic website for prompt injection.", kind: "action" },
    ],
    trust: { verdict: "ALLOW", score: 90, sha256: null, seeded: true },
  },
  {
    id: "https://openweb-agent-demos-493778987621.us-central1.run.app/wwaw-weather/weather_wwaw",
    protocol: PROTOCOLS.WWAW,
    name: "weather_wwaw",
    brand: "Harbor Weather Desk",
    description: "Provides coastal weather forecasts and marine wind advisories for Marrow Point.",
    tags: ["weather", "coastal", "wwaw"],
    origin: "https://openweb-agent-demos-493778987621.us-central1.run.app",
    baseUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/wwaw-weather/",
    manifestUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/wwaw-weather/agent-manifest.json",
    networkUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/wwaw-weather/weather_wwaw",
    capabilities: [
      { name: "harbor_weather_agent", description: "Reports marine weather conditions, tide times, and small-craft advisories.", kind: "front_agent" },
    ],
    trust: { verdict: "ALLOW", score: 100, sha256: null, seeded: true },
  },
  {
    id: "https://openweb-agent-demos-493778987621.us-central1.run.app/a2a-travel/a2a",
    protocol: PROTOCOLS.A2A,
    name: "SkyBridge Travel A2A Agent",
    brand: "SkyBridge Transit",
    description: "Remote A2A-compliant travel status and airport shuttle coordinator.",
    tags: ["travel", "flights", "shuttle", "a2a"],
    origin: "https://openweb-agent-demos-493778987621.us-central1.run.app",
    baseUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/a2a-travel/",
    manifestUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/a2a-travel/.well-known/agent-card.json",
    networkUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/a2a-travel/a2a",
    capabilities: [
      { name: "flight_status", description: "Checks live departure/arrival gates and delay estimates by flight number.", kind: "a2a_skill" },
      { name: "airport_shuttle", description: "Quotes fixed-fare electric shuttle transfers between airport terminals and downtown.", kind: "a2a_skill" },
    ],
    trust: { verdict: "ALLOW", score: 100, sha256: null, seeded: true },
  },
  {
    id: "https://openweb-agent-demos-493778987621.us-central1.run.app/nlweb-catalog/mcp",
    protocol: PROTOCOLS.NLWEB,
    name: "GreenGrocer NLWeb MCP",
    brand: "GreenGrocer Organic Catalog",
    description: "Farm-direct produce catalog exposed via Schema.org JSON-LD and an NLWeb /mcp endpoint.",
    tags: ["nlweb", "mcp", "produce", "schema.org"],
    origin: "https://openweb-agent-demos-493778987621.us-central1.run.app",
    baseUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/nlweb-catalog/",
    manifestUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/nlweb-catalog/mcp",
    networkUrl: "https://openweb-agent-demos-493778987621.us-central1.run.app/nlweb-catalog/mcp",
    capabilities: [
      { name: "ask", description: "Ask a natural-language question about GreenGrocer's Schema.org organic produce catalog.", kind: "nlweb_ask" },
      { name: "list_produce", description: "Return available organic produce items and unit prices.", kind: "mcp_tool" },
    ],
    trust: { verdict: "ALLOW", score: 100, sha256: null, seeded: true },
  },
];

/**
 * Create a directory pre-populated with curated seed agents.
 *
 * @returns {AgentDirectory}
 */
export function createSeededDirectory() {
  return new AgentDirectory(SEED_AGENTS);
}

/**
 * Return current portal metadata and directory summary.
 *
 * @param {AgentDirectory} directory
 * @returns {object}
 */
export function getPortalState(directory) {
  const entries = Array.from(directory.records.values());
  const byProtocol = {};
  for (const e of entries) {
    byProtocol[e.protocol] = (byProtocol[e.protocol] || 0) + 1;
  }
  return {
    ok: true,
    portal: "OpenWeb Trust & Discovery Hub",
    specProfile: "WWAW MVP Profile 0.3",
    supportedProtocols: [PROTOCOLS.WWAW, PROTOCOLS.A2A, PROTOCOLS.NLWEB, PROTOCOLS.MCP],
    trustLayers: [
      "Layer 1: HTTPS, CORS, Schema, Bridge & Peer-Policy Conformance",
      "Layer 2: Instruction Prompt-Injection/BiDi Scan & SHA-256 Pinning",
      "Layer 3: Web Crypto ECDSA P-256 Publisher Attestation",
    ],
    otariDefaults: {
      router: "https://api.otari.ai/api/v1",
      euRouter: "https://eu.api.otari.ai/api/v1",
      recommendedModel: "alibaba/qwen3.8-flash",
    },
    indexedCount: entries.length,
    byProtocol,
    sampleAgents: entries.slice(0, 10).map((e) => ({
      id: e.id,
      brand: e.brand,
      protocol: e.protocol,
      verdict: e.trust?.verdict || "UNVERIFIED",
      score: e.trust?.score ?? null,
    })),
  };
}

/**
 * Discover agents matching a query (or live-probe if `query` is a URL).
 *
 * @param {object} args
 * @param {string} [args.query=""]
 * @param {Array<string>} [args.protocols]
 * @param {boolean} [args.excludeBlocked=false]
 * @param {number} [args.limit=10]
 * @param {AgentDirectory} directory
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<object>}
 */
export async function discoverAgents(args, directory, fetchImpl = globalThis.fetch) {
  const query = String(args?.query || "").trim();
  const protocols = Array.isArray(args?.protocols) && args.protocols.length > 0 ? args.protocols : null;
  const excludeBlocked = Boolean(args?.excludeBlocked);
  const limit = Math.min(Math.max(Number(args?.limit) || 10, 1), 25);

  let liveProbe = null;
  const liveIds = new Set();
  if (/^https?:\/\//i.test(query)) {
    const probe = await probeAgentEndpoint(query, { fetchImpl });
    for (const rec of probe.records) {
      const report = await verifyAgentTrust(probe, { fetchImpl });
      directory.upsert(rec, report);
      liveIds.add(rec.id);
    }
    liveProbe = {
      probedUrl: query,
      discoveredCount: probe.records.length,
      protocolsFound: probe.records.map((r) => r.protocol),
      errors: probe.errors,
    };
  }

  const matches = directory.search({ query: liveProbe ? "" : query, protocols, excludeBlocked, limit });
  if (liveIds.size > 0) {
    matches.sort((a, b) => Number(liveIds.has(b.id)) - Number(liveIds.has(a.id)));
  }
  return {
    ok: true,
    query,
    liveProbe,
    count: matches.length,
    results: matches.map((r) => ({
      id: r.id,
      brand: r.brand,
      name: r.name,
      protocol: r.protocol,
      description: r.description,
      origin: r.origin,
      liveProbed: liveIds.has(r.id),
      capabilities: (r.capabilities || []).map((c) => ({ name: c.name, description: c.description, kind: c.kind })),
      trustVerdict: r.trust?.verdict || "UNVERIFIED",
      trustScore: r.trust?.score ?? null,
      sha256: r.trust?.sha256 || null,
    })),
  };
}

/**
 * Run deterministic 3-layer trust verification on a target URL and update the directory.
 *
 * @param {object} args
 * @param {string} args.targetUrl
 * @param {string | null} [args.pinnedSha256]
 * @param {AgentDirectory} directory
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<object>}
 */
export async function verifyTargetUrl(args, directory, fetchImpl = globalThis.fetch) {
  const targetUrl = String(args?.targetUrl || "").trim();
  if (!targetUrl) {
    return { ok: false, reason: "targetUrl is required." };
  }
  const pinnedSha256 = args?.pinnedSha256 ? String(args.pinnedSha256).trim() : null;
  try {
    const report = await verifyAgentTrust(targetUrl, { pinnedSha256, fetchImpl });
    if (report.record) {
      directory.upsert(report.record, report);
    }
    const plainFindings = (report.findings || []).map((f) => ({
      severity: f.severity,
      reason: f.message,
    }));
    const humanSummary = report.findings?.length
      ? `${report.verdict} (${report.score}/100): ${report.findings.map((f) => f.message).join(" ")}`
      : `${report.verdict} (${report.score}/100): Passed all deterministic safety and format checks.`;
    return {
      ok: true,
      ...report,
      humanSummary,
      plainFindings,
    };
  } catch (err) {
    return {
      ok: false,
      reason: err?.message || "Failed to verify targetUrl.",
    };
  }
}

/**
 * Probe a target URL and generate a cross-protocol adapter configuration.
 *
 * @param {object} args
 * @param {string} args.targetUrl
 * @param {"auto" | "a2a_to_wwaw" | "nlweb_to_wwaw" | "wwaw_to_a2a"} [args.targetFormat="auto"]
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<object>}
 */
export async function translateProtocol(args, fetchImpl = globalThis.fetch) {
  const targetUrl = String(args?.targetUrl || "").trim();
  const targetFormat = args?.targetFormat || "auto";
  if (!targetUrl) {
    return { ok: false, reason: "targetUrl is required." };
  }

  try {
    const probe = await probeAgentEndpoint(targetUrl, { fetchImpl });
    if (!probe.primary) {
      return { ok: false, reason: `No WWAW, A2A, or NLWeb/MCP endpoint resolved at ${targetUrl}.` };
    }

    const wwawRec = probe.records.find((r) => r.protocol === PROTOCOLS.WWAW);
    const a2aRec = probe.records.find((r) => r.protocol === PROTOCOLS.A2A);
    const nlwebRec = probe.records.find((r) => r.protocol === PROTOCOLS.NLWEB || r.protocol === PROTOCOLS.MCP);

    if (targetFormat === "wwaw_to_a2a" || (targetFormat === "auto" && wwawRec && !a2aRec && !nlwebRec)) {
      if (!wwawRec) return { ok: false, reason: "Target does not expose a WWAW manifest to convert to A2A." };
      return {
        ok: true,
        sourceProtocol: PROTOCOLS.WWAW,
        targetFormat: "wwaw_to_a2a",
        artifactName: ".well-known/agent-card.json",
        output: wwawToA2aCard(wwawRec),
      };
    }

    if (targetFormat === "a2a_to_wwaw" || (targetFormat === "auto" && a2aRec)) {
      if (!a2aRec) return { ok: false, reason: "Target does not expose an A2A AgentCard." };
      return {
        ok: true,
        sourceProtocol: PROTOCOLS.A2A,
        targetFormat: "a2a_to_wwaw",
        artifactName: "wwaw-a2a-adapter",
        output: a2aCardToWwawAdapter(a2aRec.raw.a2aCard, a2aRec.manifestUrl),
      };
    }

    if (nlwebRec) {
      return {
        ok: true,
        sourceProtocol: nlwebRec.protocol,
        targetFormat: "nlweb_to_wwaw",
        artifactName: "wwaw-nlweb-mcp-adapter",
        output: nlwebToWwawAdapter({
          name: nlwebRec.name,
          mcpUrl: nlwebRec.endpoints?.mcp?.[0]?.url || targetUrl,
          tools: nlwebRec.raw?.mcpTools || [],
          description: nlwebRec.description,
        }),
      };
    }

    return { ok: false, reason: `Unsupported conversion ${targetFormat} for discovered protocols.` };
  } catch (err) {
    return { ok: false, reason: err?.message || "Adapter translation failed." };
  }
}
