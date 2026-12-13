/**
 * Zero-key interactive workbench controller for the OpenWeb Trust & Discovery Hub.
 */

import {
  LocalPinStore,
  generateSigningKeyPair,
  signTrustAttestation,
  registerTrustCardElement,
} from "./lib/openweb-trust/index.js";
import {
  createSeededDirectory,
  discoverAgents,
  verifyTargetUrl,
  translateProtocol,
} from "./portal-core.js";
import { initJargonTooltips, JoyrideTour } from "./joyride.js";

registerTrustCardElement();

const directory = createSeededDirectory();
const pinStore = new LocalPinStore();

const ROGUE_DEMO_URL = "https://openweb-agent-demos-493778987621.us-central1.run.app/rogue-shop/rogue_shop";

const VERDICT_HINTS = {
  ALLOW: "Safe: Passed HTTPS/CORS, schema, and prompt-injection checks.",
  CAUTION: "Review carefully: Some warnings or missing optional checks.",
  BLOCK: "Blocked: Detected unsafe instructions, prompt injection, or file tampering.",
  UNVERIFIED: "Not yet audited live. Click 'Inspect Trust' to scan now.",
};

let lastVerifiedReport = null;
let currentKeyPair = null;
let lastAdapterResult = null;

function updateOwnerButtons() {
  const ownerConfirmed = Boolean(document.querySelector("#chk-confirm-owner")?.checked);
  const genBtn = document.querySelector("#btn-gen-keys");
  const signBtn = document.querySelector("#btn-sign-attestation");
  if (genBtn) genBtn.disabled = !ownerConfirmed;
  if (signBtn) signBtn.disabled = !(ownerConfirmed && lastVerifiedReport?.sha256 && currentKeyPair);
}

function initTabs() {
  const tabs = document.querySelectorAll(".tab");
  const panels = document.querySelectorAll(".panel");
  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      const target = tab.dataset.tab;
      for (const t of tabs) {
        const active = t === tab;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", String(active));
      }
      for (const p of panels) {
        const match = p.id === `panel-${target}`;
        p.classList.toggle("active", match);
        p.hidden = !match;
      }
    });
  }
}

function switchTab(name) {
  document.querySelector(`.tab[data-tab="${name}"]`)?.click();
}

async function runDiscover(queryOverride = null) {
  const queryInput = document.querySelector("#discover-query");
  const protoSelect = document.querySelector("#discover-protocol");
  const status = document.querySelector("#discover-status");
  const grid = document.querySelector("#discover-results");

  if (queryOverride !== null && queryInput) {
    queryInput.value = queryOverride;
  }

  const query = queryInput?.value.trim() || "";
  const proto = protoSelect?.value || "";
  status.textContent = /^https?:\/\//i.test(query)
    ? `Live-probing ${query} across WWAW, A2A, and NLWeb/MCP…`
    : "Searching directory…";

  const res = await discoverAgents(
    {
      query,
      protocols: proto ? [proto] : [],
      limit: 20,
    },
    directory,
  );

  if (res.liveProbe) {
    const found = res.liveProbe.protocolsFound.join(", ") || "none";
    status.textContent = `Live probe of ${res.liveProbe.probedUrl}: found [${found}]. Click "Inspect Trust" on any card below to view the full safety breakdown.`;
  } else {
    status.textContent = `Showing ${res.count} agent website(s)${query ? ` matching "${query}"` : ""}. Click "Inspect Trust" or "Convert Format" on any card.`;
  }

  renderAgentCards(grid, res.results);
}

function renderAgentCards(container, items) {
  container.replaceChildren();
  if (!items || items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "status-line";
    empty.textContent = "No matching agents found. Paste any public http(s) URL above or click one of the Quick Example buttons.";
    container.appendChild(empty);
    return;
  }

  for (const item of items) {
    const card = document.createElement("article");
    card.className = item.liveProbed ? "agent-card live-probed" : "agent-card";

    const top = document.createElement("div");
    top.className = "agent-card-top";
    const title = document.createElement("h3");
    title.textContent = item.liveProbed ? `★ ${item.brand || item.name}` : (item.brand || item.name);
    const verdict = document.createElement("span");
    const vText = item.trustVerdict || "UNVERIFIED";
    verdict.className = `verdict-pill verdict-${vText}`;
    verdict.title = VERDICT_HINTS[vText] || "";
    verdict.textContent = item.trustScore != null ? `${vText} (${item.trustScore}/100)` : vText;
    top.append(title, verdict);

    const urlEl = document.createElement("div");
    urlEl.className = "url";
    urlEl.textContent = `${String(item.protocol || "").toUpperCase()} · ${item.id}`;

    const desc = document.createElement("p");
    desc.textContent = item.description || "No description published.";

    const tags = document.createElement("div");
    tags.className = "tag-row";
    for (const cap of (item.capabilities || []).slice(0, 4)) {
      const chip = document.createElement("span");
      chip.className = "tag";
      chip.textContent = cap.name;
      if (cap.description) chip.title = cap.description;
      tags.appendChild(chip);
    }

    const actions = document.createElement("div");
    actions.className = "card-actions";
    const auditBtn = document.createElement("button");
    auditBtn.type = "button";
    auditBtn.className = "btn primary";
    auditBtn.textContent = "Inspect Trust";
    auditBtn.addEventListener("click", () => {
      document.querySelector("#trust-url").value = item.id;
      switchTab("trust");
      void runTrustAudit();
    });

    const adaptBtn = document.createElement("button");
    adaptBtn.type = "button";
    adaptBtn.className = "btn";
    adaptBtn.textContent = "Convert Format";
    adaptBtn.addEventListener("click", () => {
      document.querySelector("#adapter-url").value = item.id;
      switchTab("adapter");
      void runAdapter();
    });

    actions.append(auditBtn, adaptBtn);
    card.append(top, urlEl, desc, tags, actions);
    container.appendChild(card);
  }
}

async function runTrustAudit(overridePin = null) {
  const urlInput = document.querySelector("#trust-url");
  const pinInput = document.querySelector("#trust-pin");
  const status = document.querySelector("#trust-status");
  const mount = document.querySelector("#trust-card-mount");

  const targetUrl = urlInput.value.trim();
  if (!targetUrl) return;

  const savedPin = overridePin ?? (pinInput.value.trim() || pinStore.getPin(targetUrl));
  if (savedPin && !pinInput.value.trim()) {
    pinInput.value = savedPin;
  }

  status.textContent = `Running 3-layer deterministic safety check on ${targetUrl}…`;
  const result = await verifyTargetUrl({ targetUrl, pinnedSha256: savedPin }, directory);
  if (!result.ok) {
    status.textContent = `Verification error: ${result.reason}`;
    mount.replaceChildren();
    return;
  }

  lastVerifiedReport = result;
  status.textContent = `Result: ${result.verdict} (${result.score}/100) — ${VERDICT_HINTS[result.verdict] || ""}`;

  const card = document.createElement("agent-trust-card");
  card.setAttribute("interactive", "");
  card.report = result;
  card.addEventListener("trust-pin", () => pinCurrentReport());
  mount.replaceChildren(card);

  document.querySelector("#btn-pin-current").disabled = !result.sha256;
  document.querySelector("#btn-simulate-drift").disabled = !result.sha256;
  updateOwnerButtons();
}

function pinCurrentReport() {
  if (!lastVerifiedReport?.sha256) return;
  pinStore.setPin(lastVerifiedReport.targetUrl, lastVerifiedReport.sha256, {
    verdict: lastVerifiedReport.verdict,
    protocol: lastVerifiedReport.protocol,
  });
  document.querySelector("#trust-pin").value = lastVerifiedReport.sha256;
  document.querySelector("#trust-status").textContent = `Pinned SHA-256 ${lastVerifiedReport.sha256.slice(0, 16)}… Now click "Simulate 1-Byte Tamper" to test drift blocking.`;
}

async function runAdapter(urlOverride = null, formatOverride = null) {
  const urlInput = document.querySelector("#adapter-url");
  const formatSelect = document.querySelector("#adapter-format");
  if (urlOverride !== null && urlInput) urlInput.value = urlOverride;
  if (formatOverride !== null && formatSelect) formatSelect.value = formatOverride;

  const targetUrl = urlInput.value.trim();
  const targetFormat = formatSelect.value;
  const status = document.querySelector("#adapter-status");
  const out = document.querySelector("#adapter-output");
  const liveRunner = document.querySelector("#adapter-live-runner");
  const liveDesc = document.querySelector("#adapter-live-desc");
  const liveQueryInput = document.querySelector("#adapter-test-query");
  const liveOut = document.querySelector("#adapter-live-output");
  if (!targetUrl) return;

  status.textContent = `Probing ${targetUrl} and converting format (${targetFormat})…`;
  const res = await translateProtocol({ targetUrl, targetFormat });
  if (!res.ok) {
    lastAdapterResult = null;
    if (liveRunner) liveRunner.hidden = true;
    status.textContent = `Adapter error: ${res.reason}`;
    out.textContent = `// Error: ${res.reason}`;
    return;
  }

  lastAdapterResult = res;
  status.textContent = `Converted ${res.sourceProtocol.toUpperCase()} → ${res.targetFormat} (${res.artifactName}). Ready to copy or test live below.`;
  out.textContent = JSON.stringify(res.output, null, 2);

  if (liveRunner) {
    if (res.targetFormat === "a2a_to_wwaw" || res.targetFormat === "nlweb_to_wwaw") {
      liveRunner.hidden = false;
      const src = res.output?.networkJson?.metadata?.adapter_source || {};
      if (res.targetFormat === "a2a_to_wwaw") {
        liveDesc.textContent = `This WWAW config wraps the remote A2A endpoint (${src.service_url}). Send a real task using the generated JSON-RPC template:`;
        liveQueryInput.value = "Check status of flight SB402";
      } else {
        const toolList = res.output?.networkJson?.tools?.[0]?.tools?.[0]?.tools || ["ask"];
        liveDesc.textContent = `This WWAW config wraps the remote NLWeb/MCP server (${src.mcp_url}) with tools [${toolList.join(", ")}]. Run a real MCP call right now:`;
        liveQueryInput.value = "apples";
      }
      liveOut.textContent = '// Click "Send Live Request via Converted Config" above to execute.';
    } else {
      liveRunner.hidden = true;
    }
  }
}

async function runLiveAdapterQuery() {
  if (!lastAdapterResult) return;
  const query = document.querySelector("#adapter-test-query")?.value.trim();
  const liveOut = document.querySelector("#adapter-live-output");
  if (!query || !liveOut) return;

  const src = lastAdapterResult.output?.networkJson?.metadata?.adapter_source || {};
  liveOut.textContent = "// Sending live request using converted config…";

  try {
    if (lastAdapterResult.targetFormat === "a2a_to_wwaw") {
      const endpoint = src.service_url;
      const template = structuredClone(lastAdapterResult.output.a2aBridgeRequestTemplate);
      template.params.message.parts[0].text = query;
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(template),
      });
      const json = await resp.json();
      liveOut.textContent = JSON.stringify({
        usedAdapterNetwork: lastAdapterResult.output.networkName,
        targetEndpoint: endpoint,
        requestSent: template,
        liveResponse: json,
      }, null, 2);
    } else if (lastAdapterResult.targetFormat === "nlweb_to_wwaw") {
      const endpoint = src.mcp_url;
      const tools = lastAdapterResult.output?.networkJson?.tools?.[0]?.tools?.[0]?.tools || ["ask"];
      const toolName = tools.includes("ask") ? "ask" : tools[0];
      const rpc = {
        jsonrpc: "2.0",
        id: "adapter-live-1",
        method: "tools/call",
        params: {
          name: toolName,
          arguments: { query },
        },
      };
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rpc),
      });
      const json = await resp.json();
      liveOut.textContent = JSON.stringify({
        usedAdapterNetwork: lastAdapterResult.output.networkName,
        targetEndpoint: endpoint,
        requestSent: rpc,
        liveResponse: json,
      }, null, 2);
    }
  } catch (err) {
    liveOut.textContent = `// Live call failed: ${err?.message || err}`;
  }
}

function wireEvents(tour) {
  document.querySelector("#btn-start-tour")?.addEventListener("click", () => {
    tour.start(0);
  });

  document.querySelector("#btn-demo-rogue")?.addEventListener("click", () => {
    document.querySelector("#trust-url").value = ROGUE_DEMO_URL;
    document.querySelector("#trust-pin").value = "";
    switchTab("trust");
    document.querySelector("#panel-trust")?.scrollIntoView({ behavior: "smooth", block: "start" });
    void runTrustAudit();
  });

  document.querySelector("#discover-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    void runDiscover();
  });

  document.querySelector("#discover-protocol")?.addEventListener("change", () => {
    void runDiscover();
  });

  for (const btn of document.querySelectorAll("[data-probe-url]")) {
    btn.addEventListener("click", () => {
      void runDiscover(btn.dataset.probeUrl);
    });
  }

  document.querySelector("#trust-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    void runTrustAudit();
  });

  document.querySelector("#btn-pin-current")?.addEventListener("click", pinCurrentReport);

  document.querySelector("#btn-simulate-drift")?.addEventListener("click", () => {
    if (!lastVerifiedReport?.sha256) return;
    const tamperedPin = (lastVerifiedReport.sha256[0] === "0" ? "1" : "0") + lastVerifiedReport.sha256.slice(1);
    document.querySelector("#trust-pin").value = tamperedPin;
    void runTrustAudit(tamperedPin);
  });

  document.querySelector("#btn-clear-pin")?.addEventListener("click", () => {
    const url = document.querySelector("#trust-url").value.trim();
    if (url) pinStore.removePin(url);
    document.querySelector("#trust-pin").value = "";
    document.querySelector("#trust-status").textContent = "Cleared saved SHA-256 pin.";
  });

  document.querySelector("#chk-confirm-owner")?.addEventListener("change", updateOwnerButtons);

  document.querySelector("#btn-gen-keys")?.addEventListener("click", async () => {
    if (!document.querySelector("#chk-confirm-owner")?.checked) return;
    currentKeyPair = await generateSigningKeyPair();
    document.querySelector("#attestation-output").textContent = JSON.stringify(
      { keyId: currentKeyPair.keyId, publicKeyJwk: currentKeyPair.publicKeyJwk, note: "Private key held in memory only—never publish this." },
      null,
      2,
    );
    updateOwnerButtons();
  });

  document.querySelector("#btn-sign-attestation")?.addEventListener("click", async () => {
    if (!document.querySelector("#chk-confirm-owner")?.checked || !currentKeyPair || !lastVerifiedReport?.sha256) return;
    const attestation = await signTrustAttestation({
      agentId: lastVerifiedReport.record?.id || lastVerifiedReport.targetUrl,
      issuer: lastVerifiedReport.record?.origin || new URL(lastVerifiedReport.targetUrl).origin,
      sha256: lastVerifiedReport.sha256,
      privateKeyJwk: currentKeyPair.privateKeyJwk,
      publicKeyJwk: currentKeyPair.publicKeyJwk,
      keyId: currentKeyPair.keyId,
    });
    document.querySelector("#attestation-output").textContent = JSON.stringify(attestation, null, 2);
  });

  for (const btn of document.querySelectorAll("[data-adapt-url]")) {
    btn.addEventListener("click", () => {
      void runAdapter(btn.dataset.adaptUrl, btn.dataset.adaptFormat || "auto");
    });
  }

  document.querySelector("#adapter-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    void runAdapter();
  });

  document.querySelector("#adapter-run-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    void runLiveAdapterQuery();
  });
}

initTabs();
initJargonTooltips();
const tour = new JoyrideTour({ switchTab });
wireEvents(tour);
void runDiscover();

if (tour.shouldAutoStart()) {
  tour.start(0);
}
