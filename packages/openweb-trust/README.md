# `@openweb/trust-discovery`

Zero-dependency ESM SDK and `<agent-trust-card>` Web Component for the **Open Agentic Web (WWAW MVP Profile 0.3)**, **A2A (`/.well-known/agent-card.json`)**, and **NLWeb (`/mcp` + Schema.org JSON-LD)**.

* **Live Interactive Host Demo:** https://openweb-trust-hub-493778987621.us-central1.run.app/sdk-demo.html
* **Live Portal:** https://openweb-trust-hub-493778987621.us-central1.run.app/

## Quick Usage

```js
import {
  AgentDirectory,
  probeAgentEndpoint,
  verifyAgentTrust,
  wrapConsent,
  wrapLinkResolver,
  registerTrustCardElement,
} from "@openweb/trust-discovery";

registerTrustCardElement();

// 1. Verify any WWAW, A2A, or NLWeb/MCP endpoint before contacting it
const report = await verifyAgentTrust("https://example.com/my_agent");
console.log(report.verdict, report.score, report.sha256);

// 2. Drop-in pre-consent safety guard for any nsDeploy / WWAW site
wrapConsent(booted.engine, {
  blockOnCritical: true,
  autoPinOnAllow: true,
  onReport: (trustReport) => {
    const card = document.createElement("agent-trust-card");
    card.report = trustReport;
    document.querySelector("#trust-slot").replaceChildren(card);
  },
});

// 3. Dynamically resolve unbound symbolic peer links at runtime
const directory = new AgentDirectory();
await directory.registerFromUrl("https://example.com/my_agent");
wrapLinkResolver(booted.engine, directory);
```

## Subpath Exports

* `@openweb/trust-discovery/protocols` — URL normalization and credential-free CORS probing
* `@openweb/trust-discovery/discovery` — `probeAgentEndpoint`, `probeMcpEndpoint`, `AgentDirectory`
* `@openweb/trust-discovery/adapters` — `a2aCardToWwawAdapter`, `nlwebToWwawAdapter`, `wwawToA2aCard`
* `@openweb/trust-discovery/trust` — 3-layer deterministic `verifyAgentTrust`, SHA-256 pinning, ECDSA P-256 sign/verify
* `@openweb/trust-discovery/consent-guard` — `wrapConsent`, `wrapLinkResolver`, `LocalPinStore`
* `@openweb/trust-discovery/trust-card` — `<agent-trust-card>` Shadow DOM Web Component
