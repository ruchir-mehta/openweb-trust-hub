/**
 * Registers page-local actions for the OpenWeb Trust & Discovery Hub assistant.
 */

import {
  createSeededDirectory,
  getPortalState,
  discoverAgents,
  verifyTargetUrl,
  translateProtocol,
} from "./portal-core.js";

const sharedDirectory = createSeededDirectory();

export function getSharedDirectory() {
  return sharedDirectory;
}

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getPortalStateAction());
    actions.register(SiteActions.discoverAgentsAction());
    actions.register(SiteActions.verifyAgentTrustAction());
    actions.register(SiteActions.translateProtocolAdapterAction());
  }

  static getPortalStateAction() {
    return {
      name: "get_portal_state",
      description: "Read the portal's supported protocols (WWAW, A2A, NLWeb, MCP), 3-layer trust checks, Otari defaults, and currently indexed agents. Call this first when asked what the portal supports.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => getPortalState(sharedDirectory),
    };
  }

  static discoverAgentsAction() {
    return {
      name: "discover_agents",
      description: "Search indexed agents across WWAW, A2A, and NLWeb/MCP by keyword or capability, or pass an http(s) URL to live-probe and index it.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: {
            type: "string",
            description: "Capability keywords (e.g. 'cloud pricing', 'flight') or a full http(s) URL to probe.",
          },
          protocols: {
            type: "array",
            items: { type: "string", enum: ["wwaw", "a2a", "nlweb", "mcp"] },
            description: "Optional protocol filter.",
          },
          excludeBlocked: {
            type: "boolean",
            description: "Skip agents whose Trust Verdict is BLOCK.",
          },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 25,
            description: "Max number of results to return.",
          },
        },
      },
      execute: (args) => discoverAgents(args, sharedDirectory),
    };
  }

  static verifyAgentTrustAction() {
    return {
      name: "verify_agent_trust",
      description: "Audit any WWAW, A2A, or NLWeb/MCP URL using deterministic 3-layer verification (HTTPS/CORS/schema, prompt-injection/BiDi scan + SHA-256 drift check, and optional ECDSA P-256 attestation). Returns ALLOW, CAUTION, or BLOCK.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["targetUrl"],
        properties: {
          targetUrl: {
            type: "string",
            description: "Public http(s) URL of the website, manifest, A2A card, or MCP endpoint.",
          },
          pinnedSha256: {
            type: "string",
            description: "Optional expected SHA-256 hex digest to detect 1-byte drift.",
          },
        },
      },
      execute: (args) => verifyTargetUrl(args, sharedDirectory),
    };
  }

  static translateProtocolAdapterAction() {
    return {
      name: "translate_protocol_adapter",
      description: "Probe a target agent URL and convert it between WWAW, A2A AgentCard, and NLWeb/MCP formats.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["targetUrl"],
        properties: {
          targetUrl: {
            type: "string",
            description: "Public http(s) URL to probe and adapt.",
          },
          targetFormat: {
            type: "string",
            enum: ["auto", "a2a_to_wwaw", "nlweb_to_wwaw", "wwaw_to_a2a"],
            description: "Desired output adapter format.",
          },
        },
      },
      execute: (args) => translateProtocol(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
