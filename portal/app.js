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

registerTrustCardElement();

const directory = createSeededDirectory();
const pinStore = new LocalPinStore();

let lastVerifiedReport = null;
let currentKeyPair = null;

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
    ? `Probing ${query} across WWAW, A2A, and NLWeb/MCP…`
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
    status.textContent = `Live probe of ${res.liveProbe.probedUrl}: protocols found = [${found}]. Showing ${res.count} directory entry(ies).`;
  } else {
    status.textContent = `Showing ${res.count} agent(s)${query ? ` matching "${query}"` : ""}.`;
  }

  renderAgentCards(grid, res.results);
}

function renderAgentCards(container, items) {
  container.replaceChildren();
  if (!items || items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "status-line";
    empty.textContent = "No matching agents found. Paste any public http(s) URL above to live-probe it.";
    container.appendChild(empty);
    return;
  }

  for (const item of items) {
    const card = document.createElement("article");
    card.className = "agent-card";

    const top = document.createElement("div");
    top.className = "agent-card-top";
    const title = document.createElement("h3");
    title.textContent = item.brand || item.name;
    const verdict = document.createElement("span");
    const vText = item.trustVerdict || "UNVERIFIED";
    verdict.className = `verdict-pill verdict-${vText}`;
    verdict.textContent = item.trustScore != null ? `${vText} (${item.trustScore})` : vText;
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
    adaptBtn.textContent = "Adapt";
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

  status.textContent = `Running 3-layer deterministic verification on ${targetUrl}…`;
  const result = await verifyTargetUrl({ targetUrl, pinnedSha256: savedPin }, directory);
  if (!result.ok) {
    status.textContent = `Verification error: ${result.reason}`;
    mount.replaceChildren();
    return;
  }

  lastVerifiedReport = result;
  status.textContent = `Completed at ${result.verifiedAt}. Verdict: ${result.verdict} (${result.score}/100).`;

  const card = document.createElement("agent-trust-card");
  card.setAttribute("interactive", "");
  card.report = result;
  card.addEventListener("trust-pin", () => pinCurrentReport());
  mount.replaceChildren(card);

  document.querySelector("#btn-pin-current").disabled = !result.sha256;
  document.querySelector("#btn-simulate-drift").disabled = !result.sha256;
  document.querySelector("#btn-sign-attestation").disabled = !(result.sha256 && currentKeyPair);
}

function pinCurrentReport() {
  if (!lastVerifiedReport?.sha256) return;
  pinStore.setPin(lastVerifiedReport.targetUrl, lastVerifiedReport.sha256, {
    verdict: lastVerifiedReport.verdict,
    protocol: lastVerifiedReport.protocol,
  });
  document.querySelector("#trust-pin").value = lastVerifiedReport.sha256;
  document.querySelector("#trust-status").textContent = `Pinned SHA-256 ${lastVerifiedReport.sha256.slice(0, 16)}… for ${lastVerifiedReport.targetUrl}.`;
}

async function runAdapter() {
  const targetUrl = document.querySelector("#adapter-url").value.trim();
  const targetFormat = document.querySelector("#adapter-format").value;
  const status = document.querySelector("#adapter-status");
  const out = document.querySelector("#adapter-output");
  if (!targetUrl) return;

  status.textContent = `Probing ${targetUrl} and generating ${targetFormat} adapter…`;
  const res = await translateProtocol({ targetUrl, targetFormat });
  if (!res.ok) {
    status.textContent = `Adapter error: ${res.reason}`;
    out.textContent = `// Error: ${res.reason}`;
    return;
  }

  status.textContent = `Generated ${res.artifactName} from ${res.sourceProtocol.toUpperCase()} (${res.targetFormat}).`;
  out.textContent = JSON.stringify(res.output, null, 2);
}

function wireEvents() {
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

  document.querySelector("#btn-gen-keys")?.addEventListener("click", async () => {
    currentKeyPair = await generateSigningKeyPair();
    document.querySelector("#attestation-output").textContent = JSON.stringify(
      { keyId: currentKeyPair.keyId, publicKeyJwk: currentKeyPair.publicKeyJwk, note: "Private key held in memory only." },
      null,
      2,
    );
    document.querySelector("#btn-sign-attestation").disabled = !lastVerifiedReport?.sha256;
  });

  document.querySelector("#btn-sign-attestation")?.addEventListener("click", async () => {
    if (!currentKeyPair || !lastVerifiedReport?.sha256) return;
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

  document.querySelector("#adapter-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    void runAdapter();
  });
}

initTabs();
wireEvents();
void runDiscover();
