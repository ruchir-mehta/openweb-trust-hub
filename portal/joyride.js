/**
 * Lightweight, zero-dependency Joyride tour and accessible jargon tooltip enhancer
 * for the OpenWeb Trust & Discovery Hub.
 */

const TOUR_STORAGE_KEY = "openweb_joyride_seen_v1";

export const TOUR_STEPS = [
  {
    title: "Welcome! What does this site do?",
    body: "Think of this as a directory + safety check for AI agents on websites. Before your AI assistant connects to another website's agent, you can verify it is safe, see what it can access, and even convert incompatible formats.",
    targetSelector: "#how-it-works",
    tab: null,
  },
  {
    title: "Step 1: Find & Test Any Agent Website",
    body: "Search our directory or click one of the Quick Test buttons below. Try clicking 'Demo Rogue Site (Unsafe)' to watch our scanner catch a fake shopping site trying to steal secrets—no AI API key needed!",
    targetSelector: "#demo-quick-links",
    tab: "discover",
  },
  {
    title: "Step 2: Safety Report & Tamper Lock",
    body: "Every site gets a clear ALLOW, CAUTION, or BLOCK badge. You can also 'lock' a site's digital fingerprint (SHA-256) and click 'Simulate 1-Byte Drift' to see how silent edits are blocked automatically.",
    targetSelector: "#panel-trust .trust-actions-bar",
    tab: "trust",
  },
  {
    title: "Step 3: Format Converter (Cross-Protocol Bridge)",
    body: "Websites speak different AI agent standards (WWAW, A2A, NLWeb/MCP). Paste any site URL—or click a Quick Demo—to translate it into a WWAW config and run a live test query with it.",
    targetSelector: "#adapter-form",
    tab: "adapter",
  },
  {
    title: "Step 4: Live SDK Demo for Website Builders",
    body: "Developers can protect any Open Agentic Website with 4 lines of code. Click 'Open Live SDK Demo' here to watch our middleware block an unsafe partner call before a user even sees a consent dialog.",
    targetSelector: "#btn-open-sdk-demo",
    tab: "sdk",
  },
  {
    title: "Step 5: Chat Using Your Own AI Key (Otari)",
    body: "Everything above works with zero AI keys. Below, you can also chat with our built-in AI Concierge by clicking 'AI model settings' -> 'Connect with Otari' (or pasting your own LLM key).",
    targetSelector: "#assistant",
    tab: "discover",
  },
];

/**
 * Initialize keyboard- and hover-accessible tooltips on all `.jargon` elements.
 * Uses native `title` as fallback and renders a crisp floating tooltip on hover/focus.
 */
export function initJargonTooltips() {
  let tipEl = document.querySelector("#jargon-tooltip");
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.id = "jargon-tooltip";
    tipEl.className = "jargon-tooltip";
    tipEl.setAttribute("role", "tooltip");
    tipEl.hidden = true;
    document.body.appendChild(tipEl);
  }

  const show = (target) => {
    const text = target.getAttribute("data-tip") || target.getAttribute("title");
    if (!text) return;
    // Prevent duplicate native browser tooltip while custom popover is visible
    if (target.hasAttribute("title")) {
      target.setAttribute("data-native-title", target.getAttribute("title"));
      target.removeAttribute("title");
    }
    tipEl.textContent = text;
    tipEl.hidden = false;

    const rect = target.getBoundingClientRect();
    const tipRect = tipEl.getBoundingClientRect();
    const left = Math.min(
      Math.max(12, rect.left + rect.width / 2 - tipRect.width / 2),
      window.innerWidth - tipRect.width - 12,
    );
    const showAbove = rect.top > tipRect.height + 16;
    const top = showAbove
      ? rect.top + window.scrollY - tipRect.height - 8
      : rect.bottom + window.scrollY + 8;

    tipEl.style.left = `${left + window.scrollX}px`;
    tipEl.style.top = `${top}px`;
  };

  const hide = (target) => {
    tipEl.hidden = true;
    if (target?.hasAttribute("data-native-title")) {
      target.setAttribute("title", target.getAttribute("data-native-title"));
      target.removeAttribute("data-native-title");
    }
  };

  for (const el of document.querySelectorAll(".jargon")) {
    if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
    el.addEventListener("mouseenter", () => show(el));
    el.addEventListener("mouseleave", () => hide(el));
    el.addEventListener("focus", () => show(el));
    el.addEventListener("blur", () => hide(el));
  }
}

/**
 * Interactive Joyride tour controller with spotlight, Next/Back, Skip button, and Esc support.
 */
export class JoyrideTour {
  /**
   * @param {object} options
   * @param {(tabName: string) => void} [options.switchTab]
   * @param {Array<object>} [options.steps]
   * @param {string} [options.storageKey]
   */
  constructor({ switchTab = null, steps = TOUR_STEPS, storageKey = TOUR_STORAGE_KEY } = {}) {
    this.switchTab = switchTab;
    this.steps = steps;
    this.storageKey = storageKey;
    this.index = 0;
    this.active = false;
    this.overlay = null;
    this.card = null;
    this.highlightedEl = null;
    this._onKeyDown = (e) => {
      if (this.active && e.key === "Escape") {
        this.finish(true);
      }
    };
    this._onResize = () => {
      if (this.active) this.positionCard();
    };
  }

  shouldAutoStart() {
    try {
      return !window.localStorage.getItem(this.storageKey);
    } catch {
      return false;
    }
  }

  start(startIndex = 0) {
    this.index = Math.max(0, Math.min(startIndex, this.steps.length - 1));
    this.active = true;
    this.ensureDom();
    this.overlay.hidden = false;
    this.card.hidden = false;
    document.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("resize", this._onResize);
    this.renderStep();
  }

  finish(skipped = false) {
    this.active = false;
    this.clearHighlight();
    if (this.overlay) this.overlay.hidden = true;
    if (this.card) this.card.hidden = true;
    document.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("resize", this._onResize);
    try {
      window.localStorage.setItem(this.storageKey, skipped ? "skipped" : "completed");
    } catch {
      // Ignore storage errors
    }
  }

  ensureDom() {
    if (this.overlay && this.card) return;

    this.overlay = document.createElement("div");
    this.overlay.className = "joyride-backdrop";
    this.overlay.hidden = true;
    this.overlay.addEventListener("click", () => this.finish(true));

    this.card = document.createElement("div");
    this.card.className = "joyride-card";
    this.card.setAttribute("role", "dialog");
    this.card.setAttribute("aria-modal", "true");
    this.card.setAttribute("aria-labelledby", "joyride-title");
    this.card.hidden = true;

    const topRow = document.createElement("div");
    topRow.className = "joyride-top";
    this.stepCounter = document.createElement("span");
    this.stepCounter.className = "joyride-counter";

    this.skipBtn = document.createElement("button");
    this.skipBtn.type = "button";
    this.skipBtn.className = "joyride-skip";
    this.skipBtn.textContent = "Skip tour";
    this.skipBtn.addEventListener("click", () => this.finish(true));
    topRow.append(this.stepCounter, this.skipBtn);

    this.titleEl = document.createElement("h3");
    this.titleEl.id = "joyride-title";
    this.titleEl.className = "joyride-title";

    this.bodyEl = document.createElement("p");
    this.bodyEl.className = "joyride-body";

    const footer = document.createElement("div");
    footer.className = "joyride-footer";

    this.backBtn = document.createElement("button");
    this.backBtn.type = "button";
    this.backBtn.className = "btn";
    this.backBtn.textContent = "Back";
    this.backBtn.addEventListener("click", () => {
      if (this.index > 0) {
        this.index--;
        this.renderStep();
      }
    });

    this.nextBtn = document.createElement("button");
    this.nextBtn.type = "button";
    this.nextBtn.className = "btn primary";
    this.nextBtn.addEventListener("click", () => {
      if (this.index < this.steps.length - 1) {
        this.index++;
        this.renderStep();
      } else {
        this.finish(false);
      }
    });

    footer.append(this.backBtn, this.nextBtn);
    this.card.append(topRow, this.titleEl, this.bodyEl, footer);

    document.body.append(this.overlay, this.card);
  }

  clearHighlight() {
    if (this.highlightedEl) {
      this.highlightedEl.classList.remove("joyride-spotlight");
      this.highlightedEl = null;
    }
  }

  renderStep() {
    const step = this.steps[this.index];
    if (step.tab && typeof this.switchTab === "function") {
      this.switchTab(step.tab);
    }

    this.stepCounter.textContent = `Step ${this.index + 1} of ${this.steps.length}`;
    this.titleEl.textContent = step.title;
    this.bodyEl.textContent = step.body;
    this.backBtn.disabled = this.index === 0;
    this.nextBtn.textContent = this.index === this.steps.length - 1 ? "Done" : "Next";

    this.clearHighlight();
    const target = document.querySelector(step.targetSelector);
    if (target) {
      this.highlightedEl = target;
      target.classList.add("joyride-spotlight");
      target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    requestAnimationFrame(() => {
      this.positionCard();
      this.nextBtn.focus();
    });
  }

  positionCard() {
    if (!this.card) return;
    const cardRect = this.card.getBoundingClientRect();
    const target = this.highlightedEl;

    if (!target) {
      this.card.style.left = `${Math.max(16, (window.innerWidth - cardRect.width) / 2) + window.scrollX}px`;
      this.card.style.top = `${Math.max(24, (window.innerHeight - cardRect.height) / 2) + window.scrollY}px`;
      return;
    }

    const rect = target.getBoundingClientRect();
    const left = Math.min(
      Math.max(12, rect.left),
      window.innerWidth - cardRect.width - 12,
    );
    const fitsBelow = rect.bottom + cardRect.height + 24 < window.innerHeight;
    const topViewport = fitsBelow
      ? rect.bottom + 14
      : Math.max(16, rect.top - cardRect.height - 14);

    this.card.style.left = `${left + window.scrollX}px`;
    this.card.style.top = `${topViewport + window.scrollY}px`;
  }
}
