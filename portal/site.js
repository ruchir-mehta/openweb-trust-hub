import {
  wrapConsent,
  wrapLinkResolver,
  registerTrustCardElement,
} from "./lib/openweb-trust/index.js";
import { getSharedDirectory } from "./site-actions.js";

registerTrustCardElement();

/**
 * Boots the WWAW browser runtime on the portal page and attaches
 * OpenWeb Trust's `wrapConsent` + `wrapLinkResolver` middleware.
 */
export class AssistantMount {
  static GREETING = "I can help you discover agents across WWAW, A2A, and NLWeb/MCP, run 3-layer trust checks before consent, and generate protocol adapters. Try asking me to search for agents or verify a site URL.";

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });

      AssistantMount.engine = booted.engine;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;

      // Wrap onConsent with our 3-layer deterministic trust gate
      wrapConsent(booted.engine, {
        blockOnCritical: true,
        autoPinOnAllow: true,
        onReport: (trustReport) => {
          const slot = document.querySelector("#consent-trust-preview");
          if (!slot) return;
          const card = document.createElement("agent-trust-card");
          card.report = trustReport;
          slot.replaceChildren(card);
        },
      });

      // Dynamically resolve unbound symbolic links from the shared directory
      wrapLinkResolver(booted.engine, getSharedDirectory());

      const needsKey = AssistantMount.needsKey(booted.engine);
      if (status) {
        status.textContent = needsKey
          ? "Assistant ready. Add an Otari or BYOK key in AI model settings below (or use the zero-key workbench above)."
          : "Assistant connected to this page.";
      }
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent = "The chat assistant could not load, but the zero-key workbench above works directly.";
      }
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  static async consent(info) {
    const decision = await AssistantMount.defaultConsent(info);
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
    return decision;
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
