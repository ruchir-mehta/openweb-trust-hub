/**
 * `<agent-trust-card>` Web Component.
 * Renders a deterministic Trust Passport for any WWAW, A2A, or NLWeb/MCP TrustReport
 * inside isolated Shadow DOM using safe textContent APIs (no raw HTML injection).
 */

const TEMPLATE_CSS = `
  :host {
    display: block;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    color: #0f172a;
    --ot-bg: #ffffff;
    --ot-border: #e2e8f0;
    --ot-muted: #475569;
    --ot-allow-bg: #ecfdf5;
    --ot-allow-fg: #065f46;
    --ot-caution-bg: #fffbeb;
    --ot-caution-fg: #92400e;
    --ot-block-bg: #fef2f2;
    --ot-block-fg: #991b1b;
  }
  .card {
    background: var(--ot-bg);
    border: 1px solid var(--ot-border);
    border-radius: 12px;
    padding: 14px 16px;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    margin-bottom: 10px;
  }
  .title-wrap {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .title {
    font-size: 15px;
    font-weight: 700;
    word-break: break-word;
  }
  .meta {
    font-size: 12px;
    color: var(--ot-muted);
    word-break: break-all;
  }
  .badges {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .badge {
    font-size: 12px;
    font-weight: 700;
    padding: 4px 10px;
    border-radius: 999px;
    letter-spacing: 0.02em;
  }
  .verdict-ALLOW { background: var(--ot-allow-bg); color: var(--ot-allow-fg); }
  .verdict-CAUTION { background: var(--ot-caution-bg); color: var(--ot-caution-fg); }
  .verdict-BLOCK { background: var(--ot-block-bg); color: var(--ot-block-fg); }
  .proto {
    font-size: 11px;
    font-weight: 600;
    padding: 3px 8px;
    border-radius: 6px;
    background: #f1f5f9;
    color: #334155;
    text-transform: uppercase;
  }
  .digest {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    color: #334155;
    background: #f8fafc;
    border: 1px solid var(--ot-border);
    border-radius: 6px;
    padding: 6px 8px;
    margin-bottom: 10px;
    word-break: break-all;
  }
  .checks {
    list-style: none;
    padding: 0;
    margin: 0 0 10px 0;
    display: grid;
    gap: 6px;
  }
  .check-item {
    font-size: 12.5px;
    display: flex;
    align-items: flex-start;
    gap: 6px;
    line-height: 1.35;
  }
  .check-body {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .check-summary {
    font-size: 11.5px;
    color: var(--ot-muted);
    line-height: 1.35;
  }
  .dot {
    font-weight: 700;
    flex: 0 0 auto;
  }
  .dot-pass { color: #059669; }
  .dot-warn { color: #d97706; }
  .dot-fail { color: #dc2626; }
  .dot-info { color: #64748b; }
  .findings {
    border-top: 1px solid var(--ot-border);
    padding-top: 8px;
    margin-top: 8px;
    font-size: 12px;
    color: #7f1d1d;
  }
  .actions {
    display: flex;
    gap: 8px;
    margin-top: 10px;
    flex-wrap: wrap;
  }
  button {
    font: inherit;
    font-size: 12.5px;
    font-weight: 600;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid var(--ot-border);
    background: #ffffff;
    cursor: pointer;
  }
  button.primary {
    background: #0f172a;
    color: #ffffff;
    border-color: #0f172a;
  }
  button:hover { opacity: 0.92; }
`;

const STATUS_SYMBOL = {
  pass: "✓",
  warn: "!",
  fail: "✕",
  info: "•",
};

/**
 * Custom element `<agent-trust-card>` displaying a TrustReport.
 * Set `element.report = trustReport` or call `element.setAttribute("report-json", ...)`.
 */
export class AgentTrustCard extends (typeof globalThis.HTMLElement === "function" ? globalThis.HTMLElement : class {}) {
  static get observedAttributes() {
    return ["report-json", "interactive", "consent-mode"];
  }

  constructor() {
    super();
    this._report = null;
    if (typeof this.attachShadow === "function") {
      this.attachShadow({ mode: "open" });
    }
  }

  set report(value) {
    this._report = value;
    this.render();
  }

  get report() {
    return this._report;
  }

  attributeChangedCallback(name, _oldValue, newValue) {
    if (name === "report-json" && newValue) {
      try {
        this._report = JSON.parse(newValue);
      } catch {
        this._report = null;
      }
    }
    this.render();
  }

  connectedCallback() {
    this.render();
  }

  render() {
    if (!this.shadowRoot) return;
    this.shadowRoot.replaceChildren();

    const style = document.createElement("style");
    style.textContent = TEMPLATE_CSS;
    this.shadowRoot.appendChild(style);

    const card = document.createElement("div");
    card.className = "card";

    if (!this._report) {
      const empty = document.createElement("div");
      empty.className = "meta";
      empty.textContent = "No TrustReport loaded.";
      card.appendChild(empty);
      this.shadowRoot.appendChild(card);
      return;
    }

    const r = this._report;
    const header = document.createElement("div");
    header.className = "header";

    const titleWrap = document.createElement("div");
    titleWrap.className = "title-wrap";
    const title = document.createElement("div");
    title.className = "title";
    title.textContent = r.record?.brand || r.record?.name || r.targetUrl || "Agent Endpoint";
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = r.targetUrl || r.record?.id || "";
    titleWrap.append(title, meta);

    const badges = document.createElement("div");
    badges.className = "badges";
    if (r.protocol) {
      const proto = document.createElement("span");
      proto.className = "proto";
      proto.textContent = r.protocol;
      badges.appendChild(proto);
    }
    const verdict = document.createElement("span");
    verdict.className = `badge verdict-${r.verdict || "CAUTION"}`;
    verdict.textContent = `${r.verdict || "CAUTION"} (${r.score ?? 0}/100)`;
    badges.appendChild(verdict);

    header.append(titleWrap, badges);
    card.appendChild(header);

    if (r.sha256) {
      const digest = document.createElement("div");
      digest.className = "digest";
      digest.textContent = `SHA-256: ${r.sha256}${r.driftDetected ? " [DRIFT DETECTED]" : ""}`;
      card.appendChild(digest);
    }

    const list = document.createElement("ul");
    list.className = "checks";
    for (const chk of r.checks || []) {
      const li = document.createElement("li");
      li.className = "check-item";
      const dot = document.createElement("span");
      dot.className = `dot dot-${chk.status || "info"}`;
      dot.textContent = STATUS_SYMBOL[chk.status] || "•";
      const body = document.createElement("div");
      body.className = "check-body";
      const txt = document.createElement("span");
      txt.textContent = `L${chk.layer}: ${chk.label}`;
      body.appendChild(txt);
      if (chk.summary) {
        const sub = document.createElement("span");
        sub.className = "check-summary";
        sub.textContent = chk.summary;
        body.appendChild(sub);
      }
      li.append(dot, body);
      list.appendChild(li);
    }
    card.appendChild(list);

    if (Array.isArray(r.findings) && r.findings.length > 0) {
      const fBox = document.createElement("div");
      fBox.className = "findings";
      for (const f of r.findings) {
        const line = document.createElement("div");
        line.textContent = `[${String(f.severity || "info").toUpperCase()}] ${f.message}`;
        fBox.appendChild(line);
      }
      card.appendChild(fBox);
    }

    if (this.hasAttribute("interactive") || this.hasAttribute("consent-mode")) {
      const actions = document.createElement("div");
      actions.className = "actions";

      const pinBtn = document.createElement("button");
      pinBtn.textContent = "Pin SHA-256";
      pinBtn.addEventListener("click", () => {
        this.dispatchEvent(new CustomEvent("trust-pin", { detail: r, bubbles: true, composed: true }));
      });
      actions.appendChild(pinBtn);

      if (this.hasAttribute("consent-mode")) {
        const allowBtn = document.createElement("button");
        allowBtn.className = "primary";
        allowBtn.textContent = r.verdict === "BLOCK" ? "Proceed Anyway" : "Trust & Allow";
        allowBtn.addEventListener("click", () => {
          this.dispatchEvent(new CustomEvent("trust-allow", { detail: r, bubbles: true, composed: true }));
        });

        const declineBtn = document.createElement("button");
        declineBtn.textContent = "Decline";
        declineBtn.addEventListener("click", () => {
          this.dispatchEvent(new CustomEvent("trust-decline", { detail: r, bubbles: true, composed: true }));
        });
        actions.append(allowBtn, declineBtn);
      }

      card.appendChild(actions);
    }

    this.shadowRoot.appendChild(card);
  }
}

/**
 * Register `<agent-trust-card>` safely in browser environments.
 *
 * @param {string} [tagName="agent-trust-card"]
 */
export function registerTrustCardElement(tagName = "agent-trust-card") {
  if (typeof globalThis.customElements !== "undefined" && !globalThis.customElements.get(tagName)) {
    globalThis.customElements.define(tagName, AgentTrustCard);
  }
}
