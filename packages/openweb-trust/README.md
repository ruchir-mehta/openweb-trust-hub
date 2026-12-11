# `@openweb/trust-discovery`

Zero-dependency ESM SDK and `<agent-trust-card>` Web Component for the **Open Agentic Web (WWAW MVP Profile 0.3)**, **A2A (`/.well-known/agent-card.json`)**, and **NLWeb (`/mcp` + Schema.org JSON-LD)**.

## Quick Usage

```js
import {
  probeAgentEndpoint,
  verifyAgentTrust,
  wrapConsent,
  registerTrustCardElement,
} from "@openweb/trust-discovery";

registerTrustCardElement();

// 1. Verify any WWAW, A2A, or NLWeb/MCP endpoint before contacting it
const report = await verifyAgentTrust("https://example.com/my_agent");
console.log(report.verdict, report.score, report.sha256);

// 2. Drop-in guard for any nsDeploy / WWAW site
wrapConsent(booted.engine, {
  blockOnCritical: true,
  autoPinOnAllow: true,
  onReport: (trustReport) => {
    const card = document.createElement("agent-trust-card");
    card.report = trustReport;
    document.querySelector("#trust-slot").replaceChildren(card);
  },
});
```
