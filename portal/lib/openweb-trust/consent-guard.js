/**
 * Drop-in WWAW runtime middleware:
 * 1) `wrapConsent(engine, options)` intercepts `engine.onConsent` to run Trust Verification
 *    and optionally auto-block or display `<agent-trust-card>` before the visitor clicks Allow.
 * 2) `wrapLinkResolver(engine, directory, options)` intercepts `engine.onLinkRequired` so
 *    unbound symbolic links can be resolved dynamically from an `AgentDirectory`.
 */

import { verifyAgentTrust, VERDICTS } from "./trust.js";

/**
 * Origin-scoped SHA-256 pin store backed by `localStorage` (with in-memory fallback for Node/tests).
 */
export class LocalPinStore {
  /**
   * @param {string} [storageKey="openweb_trust_pins_v1"]
   */
  constructor(storageKey = "openweb_trust_pins_v1") {
    this.storageKey = storageKey;
    this._memory = new Map();
  }

  _readAll() {
    try {
      if (typeof globalThis.window !== "undefined" && typeof globalThis.localStorage !== "undefined") {
        const raw = globalThis.localStorage.getItem(this.storageKey);
        return raw ? JSON.parse(raw) : {};
      }
    } catch {
      // Fallback to in-memory map
    }
    return Object.fromEntries(this._memory.entries());
  }

  _writeAll(obj) {
    try {
      if (typeof globalThis.window !== "undefined" && typeof globalThis.localStorage !== "undefined") {
        globalThis.localStorage.setItem(this.storageKey, JSON.stringify(obj));
        return;
      }
    } catch {
      // Fallback to in-memory map
    }
    this._memory = new Map(Object.entries(obj));
  }

  /**
   * Get the pinned SHA-256 digest for a target URL or origin.
   *
   * @param {string} key
   * @returns {string | null}
   */
  getPin(key) {
    const all = this._readAll();
    return all[key]?.sha256 || null;
  }

  /**
   * Save a SHA-256 fingerprint pin for a target URL or origin.
   *
   * @param {string} key
   * @param {string} sha256
   * @param {object} [meta]
   */
  setPin(key, sha256, meta = {}) {
    if (!key || !sha256) return;
    const all = this._readAll();
    all[key] = {
      sha256,
      pinnedAt: new Date().toISOString(),
      ...meta,
    };
    this._writeAll(all);
  }

  /**
   * Remove a saved pin.
   *
   * @param {string} key
   */
  removePin(key) {
    const all = this._readAll();
    delete all[key];
    this._writeAll(all);
  }
}

/**
 * Wrap `engine.onConsent` on a WWAW / nsDeploy browser engine.
 * Runs deterministic 3-layer trust verification before delegating to the site's consent UI.
 *
 * @param {object} engine - Booted nsDeploy runtime engine (`booted.engine`).
 * @param {object} [options]
 * @param {boolean} [options.blockOnCritical=true] - Automatically decline when verdict is `BLOCK`.
 * @param {boolean} [options.autoPinOnAllow=true] - Pin SHA-256 fingerprint once visitor approves.
 * @param {LocalPinStore} [options.pinStore] - Custom pin store.
 * @param {(info: object) => string | null} [options.resolveTargetUrl] - Maps consent info to full URL.
 * @param {(report: object, info: object) => Promise<void> | void} [options.onReport] - Hook to render `<agent-trust-card>`.
 * @param {typeof fetch} [options.fetchImpl] - Custom fetch implementation.
 * @returns {() => void} Unwrap function restoring the original `onConsent` handler.
 */
export function wrapConsent(engine, options = {}) {
  if (!engine || typeof engine !== "object") {
    throw new Error("wrapConsent requires a booted WWAW engine instance.");
  }

  const {
    blockOnCritical = true,
    autoPinOnAllow = true,
    pinStore = new LocalPinStore(),
    resolveTargetUrl = defaultResolveTargetUrl,
    onReport = null,
    fetchImpl = globalThis.fetch,
  } = options;

  const originalConsent = engine.onConsent;

  engine.onConsent = async (info) => {
    const targetUrl = resolveTargetUrl(info);
    let report = null;

    if (targetUrl) {
      const pinnedSha256 = pinStore.getPin(targetUrl) || pinStore.getPin(info?.peerOrigin || "");
      report = await verifyAgentTrust(targetUrl, {
        pinnedSha256,
        fetchImpl,
      });

      if (typeof onReport === "function") {
        await onReport(report, info);
      }

      if (blockOnCritical && report.verdict === VERDICTS.BLOCK) {
        return "decline";
      }
    }

    const decision = typeof originalConsent === "function"
      ? await originalConsent({ ...info, trustReport: report })
      : "allow";

    if (autoPinOnAllow && report?.sha256 && (decision === "allow" || decision === "always")) {
      const key = targetUrl || info?.peerOrigin;
      if (key) {
        pinStore.setPin(key, report.sha256, { verdict: report.verdict, protocol: report.protocol });
      }
    }

    return decision;
  };

  return () => {
    engine.onConsent = originalConsent;
  };
}

/**
 * Wrap `engine.onLinkRequired` to dynamically resolve symbolic peer links from an `AgentDirectory`.
 *
 * @param {object} engine - Booted nsDeploy runtime engine.
 * @param {import("./discovery.js").AgentDirectory} directory - Populated directory.
 * @param {object} [options]
 * @param {(candidates: Array<object>, context: object) => Promise<string | null> | string | null} [options.pickCandidate]
 * @returns {() => void} Unwrap function.
 */
export function wrapLinkResolver(engine, directory, options = {}) {
  if (!engine || !directory) {
    throw new Error("wrapLinkResolver requires both an engine and an AgentDirectory.");
  }

  const originalLinkRequired = engine.onLinkRequired;
  const { pickCandidate = null } = options;

  engine.onLinkRequired = async (context) => {
    const matches = directory.search({
      query: context?.reference || "",
      protocols: ["wwaw"],
      excludeBlocked: true,
      limit: 5,
    });

    if (matches.length > 0) {
      if (typeof pickCandidate === "function") {
        const chosen = await pickCandidate(matches, context);
        if (chosen) return chosen;
      } else {
        return matches[0].networkUrl || matches[0].id;
      }
    }

    if (typeof originalLinkRequired === "function") {
      return originalLinkRequired(context);
    }
    return null;
  };

  return () => {
    engine.onLinkRequired = originalLinkRequired;
  };
}

function defaultResolveTargetUrl(info) {
  if (!info) return null;
  if (typeof info.targetUrl === "string" && /^https?:\/\//i.test(info.targetUrl)) {
    return info.targetUrl;
  }
  const host = info.peerOrigin;
  if (!host) return null;
  if (/^https?:\/\//i.test(host)) return host;
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  return `${isLocal ? "http" : "https"}://${host}`;
}
