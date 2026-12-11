# OpenWeb Trust & Discovery Hub

A reusable cross-protocol **Discovery, Trust Verification, and Adapter** toolkit (`@openweb/trust-discovery`) plus a **WWAW MVP Profile 0.3** compliant Portal for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).

## Live Public Deployments

* **Portal (OpenWeb Trust & Discovery Hub):** https://openweb-trust-hub-493778987621.us-central1.run.app/
  * **Agent Manifest:** https://openweb-trust-hub-493778987621.us-central1.run.app/agent-manifest.json
  * **Callable Peer Network URL:** `https://openweb-trust-hub-493778987621.us-central1.run.app/openweb_trust_hub`
* **Cross-Protocol Demo Peers:** https://openweb-agent-demos-493778987621.us-central1.run.app/
  * Clean WWAW site: `https://openweb-agent-demos-493778987621.us-central1.run.app/wwaw-weather/weather_wwaw`
  * A2A AgentCard + JSON-RPC: `https://openweb-agent-demos-493778987621.us-central1.run.app/a2a-travel/.well-known/agent-card.json`
  * NLWeb (Schema.org + `POST /mcp`): `https://openweb-agent-demos-493778987621.us-central1.run.app/nlweb-catalog/`
  * Rogue WWAW fixture (`BLOCK` demo): `https://openweb-agent-demos-493778987621.us-central1.run.app/rogue-shop/rogue_shop`

## What It Solves

1. **Cross-Protocol Discovery (`WWAW` + `A2A` + `NLWeb/MCP`):**
   * Probes and normalizes **WWAW** (`agent-manifest.json`, `.network.json`, `links.json`, `bridge/`), **A2A** (`/.well-known/agent-card.json` / `agent.json`), and **NLWeb / Streamable HTTP MCP** (`/mcp` JSON-RPC `tools/list` + Schema.org JSON-LD) into a unified capability descriptor.
   * Translates between A2A/NLWeb endpoints and portable WWAW `.network.json` adapter definitions.
2. **Deterministic 3-Layer Trust Verification (Zero AI Key Required):**
   * **Layer 1 (Spec & Transport):** HTTPS, CORS `Access-Control-Allow-Origin`, schema validity, `peer_policy`, and action-bridge checks.
   * **Layer 2 (Instruction Safety & SHA-256 Pinning):** Scans public agent instructions and tool descriptions for prompt-injection/policy-override language, credential/`sly_data` exfiltration, and hidden Unicode BiDi/tag characters, and computes a SHA-256 fingerprint for 1-byte tamper/drift detection.
   * **Layer 3 (Web Crypto ECDSA P-256 Attestation):** Browser-native ES256 signing & verification for `/.well-known/agent-trust.json`.
3. **Drop-in WWAW Middleware (`wrapConsent`, `wrapLinkResolver`, `<agent-trust-card>`):**
   * Wraps `booted.engine.onConsent` on any WWAW site (without modifying `runtime/`) to verify peers and render an `<agent-trust-card>` before the visitor clicks **Allow**.
   * Wraps `booted.engine.onLinkRequired` to resolve unbound symbolic peer links dynamically.
4. **WWAW-Compliant Portal + Mozilla Otari:**
   * Includes a zero-key deterministic workbench alongside the official WWAW browser runtime configured for **Mozilla Otari** (`https://api.otari.ai/api/v1`, `alibaba/qwen3.8-flash`, `Connect with Otari` OAuth, and custom BYOK).
   * Shares `get_portal_state`, `discover_agents`, `verify_agent_trust`, and `translate_protocol_adapter` over its read-only WWAW Action Bridge (`callerOrigins: ["*"]`).

## Repository Layout

* `packages/openweb-trust/` — Reusable ESM SDK + `<agent-trust-card>` Web Component.
* `portal/` — Self-contained static WWAW Portal (ready for Cloudflare Pages, Vercel, Netlify, or GitHub Pages).
* `demos/` — 4 cross-protocol demo endpoints (`wwaw-weather`, `a2a-travel`, `nlweb-catalog`, `rogue-shop`) + `serve-demos.mjs`.
* `tests/` — Automated Node.js test suite (`tests/openweb-trust.test.mjs`).
* `reference/agentic-web/` — (Optional, gitignored) Clone upstream `https://github.com/cognizant-ai-labs/agentic-web.git` here to run `build_network.mjs` / `check_partner.mjs`.

## Local Development & Verification (Requires Node.js 22+)

1. (Optional, for WWAW validator scripts) Clone the upstream spec & scripts:
   ```shell
   git clone https://github.com/cognizant-ai-labs/agentic-web.git reference/agentic-web
   ```
2. Build & verify the portal's WWAW network files:
   ```shell
   node reference/agentic-web/skills/agentify-website/scripts/build_network.mjs portal/openweb_trust_hub.hocon --manifest portal/agent-manifest.json
   node reference/agentic-web/skills/agentify-website/scripts/build_network.mjs portal/openweb_trust_hub.hocon --manifest portal/agent-manifest.json --check
   ```
2. Run the automated test suite:
   ```shell
   node --test tests/openweb-trust.test.mjs
   ```
3. Serve the Portal + all 4 cross-protocol demos locally:
   ```shell
   node demos/serve-demos.mjs
   ```
   Then open `http://127.0.0.1:8100/`.
4. Check partner compatibility as another site's browser sees it:
   ```shell
   node reference/agentic-web/skills/agentify-website/scripts/check_partner.mjs http://127.0.0.1:8100/openweb_trust_hub
   ```
