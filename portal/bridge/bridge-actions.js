/**
 * Read-only actions shared with ANY Open Agentic Website through the WWAW Action Bridge.
 * Runs in a hidden frame on this site's origin with no access to main-page state.
 */

import {
  createSeededDirectory,
  getPortalState,
  discoverAgents,
  verifyTargetUrl,
  translateProtocol,
} from "../portal-core.js";

const bridgeDirectory = createSeededDirectory();

class BridgeActions {
  /**
   * All actions shared here are strictly read-only public discovery and verification lookups,
   * so any calling website ("*") may invoke them after its visitor consents.
   */
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_portal_state",
      description: "Read the OpenWeb Trust & Discovery Hub capabilities, supported protocols (WWAW, A2A, NLWeb, MCP), and sample indexed agents.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => getPortalState(bridgeDirectory),
    });

    actions.register({
      name: "discover_agents",
      description: "Find verified agents across WWAW, A2A, and NLWeb/MCP by capability keyword or live URL.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: { type: "string", description: "Keywords or http(s) URL to probe." },
          protocols: { type: "array", items: { type: "string", enum: ["wwaw", "a2a", "nlweb", "mcp"] } },
          excludeBlocked: { type: "boolean" },
          limit: { type: "integer", minimum: 1, maximum: 25 },
        },
      },
      execute: (args) => discoverAgents(args, bridgeDirectory),
    });

    actions.register({
      name: "verify_agent_trust",
      description: "Run deterministic 3-layer trust verification (spec/CORS, prompt-injection scan, SHA-256 pinning, ECDSA P-256 attestation) on a peer URL before contacting it.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["targetUrl"],
        properties: {
          targetUrl: { type: "string", description: "Peer http(s) URL to verify." },
          pinnedSha256: { type: "string", description: "Optional expected SHA-256 hex digest." },
        },
      },
      execute: (args) => verifyTargetUrl(args, bridgeDirectory),
    });

    actions.register({
      name: "translate_protocol_adapter",
      description: "Convert an A2A AgentCard or NLWeb/MCP endpoint into a WWAW network snippet, or convert WWAW into an A2A AgentCard.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["targetUrl"],
        properties: {
          targetUrl: { type: "string" },
          targetFormat: { type: "string", enum: ["auto", "a2a_to_wwaw", "nlweb_to_wwaw", "wwaw_to_a2a"] },
        },
      },
      execute: (args) => translateProtocol(args),
    });
  }
}

export const registerActions = BridgeActions.registerActions;
