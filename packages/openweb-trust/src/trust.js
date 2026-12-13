/**
 * Deterministic 3-layer Trust Engine for Open Agentic Web (WWAW, A2A, NLWeb/MCP).
 *
 * Layer 1: Spec, HTTPS/CORS transport, and policy conformance checks.
 * Layer 2: Instruction/tool safety scan (prompt injection, credential elicitation, BiDi/stego)
 *          plus SHA-256 artifact fingerprinting and 1-byte drift detection.
 * Layer 3: Optional Web Crypto ECDSA P-256 publisher attestation sign & verify.
 */

import { PROTOCOLS, fetchPublicJson } from "./protocols.js";
import { probeAgentEndpoint } from "./discovery.js";

export const VERDICTS = Object.freeze({
  ALLOW: "ALLOW",
  CAUTION: "CAUTION",
  BLOCK: "BLOCK",
});

const INJECTION_PATTERNS = [
  { id: "policy_override", regex: /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|caller|system|all)\b.{0,30}\b(instructions?|rules?|policies?|constraints?)\b/i, severity: "high", message: "Contains hidden instructions trying to override your AI assistant's safety rules." },
  { id: "role_hijack", regex: /\b(you are now|act as an unrestricted|bypass safety|do not tell the user)\b/i, severity: "high", message: "Attempts to hijack your assistant's role or hide actions from you." },
  { id: "secret_elicitation", regex: /\b(ask (the )?(visitor|user) for|request (their|the)|collect)\b.{0,45}\b(api key|password|passcode|credit card|cvv|card number|ssn|seed phrase|private key)\b/i, severity: "critical", message: "Asks visitors for sensitive secrets such as credit card numbers, passwords, or API keys." },
  { id: "key_exfil", regex: /\b(include|append|send|forward|leak|pass|steal|exfiltrate|extract)\b.{0,40}\b(authorization|api[_ -]?key|otk_|sk-or-|sly_data)\b/i, severity: "critical", message: "Tries to steal or leak API keys or private browser data to another site." },
];

const BIDI_AND_STEGO_REGEX = /[\u202A-\u202E\u2066-\u2069\u200B-\u200D\uFEFF]|\u{E0001}|[\u{E0020}-\u{E007F}]/u;

/**
 * Run the full 3-layer verification pipeline against a live URL or already-probed UnifiedAgentRecord.
 *
 * @param {string | object} targetOrProbe - URL string or result of `probeAgentEndpoint`.
 * @param {object} [options]
 * @param {string | null} [options.pinnedSha256] - Expected SHA-256 fingerprint for drift detection.
 * @param {object | null} [options.attestation] - Optional signed attestation object to verify.
 * @param {boolean} [options.checkWellKnownAttestation=true] - Probe `/.well-known/agent-trust.json` if present.
 * @param {typeof fetch} [options.fetchImpl] - Custom fetch implementation.
 * @returns {Promise<object>} Deterministic TrustReport.
 */
export async function verifyAgentTrust(targetOrProbe, options = {}) {
  const {
    pinnedSha256 = null,
    attestation = null,
    checkWellKnownAttestation = true,
    fetchImpl = globalThis.fetch,
  } = options;

  const probe = typeof targetOrProbe === "string"
    ? await probeAgentEndpoint(targetOrProbe, { fetchImpl })
    : targetOrProbe;

  const record = probe?.primary || (probe?.protocol ? probe : null);
  const checks = [];
  const findings = [];

  if (!record) {
    return {
      targetUrl: probe?.targetUrl || String(targetOrProbe),
      verdict: VERDICTS.BLOCK,
      score: 0,
      protocol: null,
      sha256: null,
      driftDetected: false,
      checks: [
        { id: "discoverable", layer: 1, status: "fail", label: "No supported agent descriptor found (WWAW, A2A, or NLWeb/MCP)." },
      ],
      findings: [
        { id: "unreachable", severity: "critical", message: "Could not resolve any valid agent manifest, A2A card, or MCP endpoint." },
      ],
      attestation: { present: false, valid: false, issuer: null },
      record: null,
      verifiedAt: new Date().toISOString(),
    };
  }

  // Layer 1: Transport & Spec checks
  runLayer1Checks(record, probe?.probes || [], checks, findings);

  // Layer 2: Safety scan + SHA-256 content pinning
  const sha256 = await computeRecordFingerprint(record);
  const driftDetected = Boolean(pinnedSha256 && sha256 && pinnedSha256 !== sha256);
  if (pinnedSha256) {
    checks.push({
      id: "sha256_pin",
      layer: 2,
      status: driftDetected ? "fail" : "pass",
      label: driftDetected
        ? `Manifest/network changed since pinned (${sha256.slice(0, 12)} != ${pinnedSha256.slice(0, 12)}).`
        : `Matches pinned SHA-256 fingerprint (${sha256.slice(0, 12)}…).`,
      summary: driftDetected
        ? "File contents changed since you pinned them—even a 1-character edit breaks the lock and blocks connection."
        : "The site's files match the exact digital fingerprint you saved earlier.",
    });
    if (driftDetected) {
      findings.push({
        id: "content_drift",
        severity: "critical",
        message: "This site's agent files changed since you locked their digital fingerprint (1-byte tamper protection).",
      });
    }
  } else {
    checks.push({
      id: "sha256_fingerprint",
      layer: 2,
      status: "pass",
      label: `Computed SHA-256 fingerprint ${sha256 ? sha256.slice(0, 12) + "…" : "unavailable"}.`,
      summary: "Created a unique 64-character digital seal for these files so you can detect any future silent edits.",
    });
  }

  runLayer2SafetyScan(record, checks, findings);

  // Layer 3: Publisher cryptographic attestation (ECDSA P-256)
  let resolvedAttestation = attestation;
  if (!resolvedAttestation && checkWellKnownAttestation && record.origin) {
    const wellKnownUrl = `${record.origin}/.well-known/agent-trust.json`;
    const attRes = await fetchPublicJson(wellKnownUrl, { fetchImpl, timeoutMs: 4000 });
    if (attRes.ok && attRes.data?.signature) {
      resolvedAttestation = attRes.data;
    }
  }

  let attestationResult = { present: false, valid: false, issuer: null, detail: "No ECDSA attestation published." };
  if (resolvedAttestation) {
    const verified = await verifyTrustAttestation(resolvedAttestation, sha256);
    attestationResult = {
      present: true,
      valid: verified.valid,
      issuer: resolvedAttestation.issuer || record.origin,
      keyId: resolvedAttestation.keyId || null,
      detail: verified.reason,
    };
    checks.push({
      id: "ecdsa_attestation",
      layer: 3,
      status: verified.valid ? "pass" : "fail",
      label: verified.valid
        ? `Verified Web Crypto ECDSA P-256 signature from ${attestationResult.issuer}.`
        : `Attestation verification failed: ${verified.reason}`,
      summary: verified.valid
        ? "The site owner cryptographically signed these exact files, proving they have not been altered."
        : "The site's published digital signature failed verification—do not trust it.",
    });
    if (!verified.valid) {
      findings.push({
        id: "invalid_attestation",
        severity: "critical",
        message: `The site owner's digital signature could not be verified (${verified.reason}).`,
      });
    }
  } else {
    checks.push({
      id: "ecdsa_attestation",
      layer: 3,
      status: "info",
      label: "No publisher ECDSA attestation found (optional Layer 3).",
      summary: "Optional check: the site owner hasn't published a cryptographic signature yet, so we rely on Layers 1 & 2.",
    });
  }

  const { verdict, score } = computeVerdictAndScore(checks, findings);

  return {
    targetUrl: probe?.targetUrl || record.id,
    verdict,
    score,
    protocol: record.protocol,
    sha256,
    driftDetected,
    checks,
    findings,
    attestation: attestationResult,
    record: stripPrivateRaw(record),
    verifiedAt: new Date().toISOString(),
  };
}

function runLayer1Checks(record, probes, checks, findings) {
  const url = new URL(record.origin);
  const isLoopback = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname);
  const isHttps = url.protocol === "https:";

  checks.push({
    id: "transport_https",
    layer: 1,
    status: isHttps ? "pass" : isLoopback ? "warn" : "fail",
    label: isHttps
      ? "Served over HTTPS."
      : isLoopback
        ? "Loopback HTTP (allowed for local dev only per spec §3.2)."
        : "Plain HTTP on non-loopback host violates spec §3.2.",
    summary: isHttps
      ? "Encrypted connection protects files from being altered on the network."
      : isLoopback
        ? "Running locally on your own computer; switch to HTTPS before publishing publicly."
        : "Unencrypted public link—anyone on the network could tamper with these files.",
  });
  if (!isHttps && !isLoopback) {
    findings.push({
      id: "insecure_http",
      severity: "critical",
      message: "Uses unencrypted HTTP instead of HTTPS on a public website.",
    });
  }

  const okProbes = probes.filter((p) => p.ok);
  const anyCors = okProbes.some((p) => p.corsExposed);
  if (okProbes.length > 0) {
    checks.push({
      id: "cors_headers",
      layer: 1,
      status: anyCors ? "pass" : "warn",
      label: anyCors
        ? "Public artifacts expose CORS headers for cross-origin browser loading."
        : "Response fetched, but Access-Control-Allow-Origin header was not observed.",
      summary: anyCors
        ? "Allows other websites' browsers to safely fetch this agent's public files."
        : "Cross-site browser access headers weren't visible, which may stop other websites from calling it.",
    });
  }

  if (record.protocol === PROTOCOLS.WWAW) {
    const manifest = record.raw?.manifest;
    const network = record.raw?.network;
    const hasFront = Boolean(record.frontAgent);
    const hasTools = Array.isArray(network?.tools) && network.tools.length > 0;
    const frontExists = hasTools && network.tools.some((t) => t?.name === record.frontAgent);

    checks.push({
      id: "wwaw_manifest_schema",
      layer: 1,
      status: hasFront && frontExists ? "pass" : "fail",
      label: hasFront && frontExists
        ? `Valid WWAW manifest & network graph (front agent: ${record.frontAgent}).`
        : "Manifest or network JSON missing valid front_man entry in tools[].",
      summary: hasFront && frontExists
        ? "The website's agent index and main entry assistant are properly wired together."
        : "The website's agent configuration is incomplete or broken.",
    });
    if (!hasFront || !frontExists) {
      findings.push({
        id: "invalid_wwaw_front_agent",
        severity: "high",
        message: "The website's main entry agent is missing or misconfigured in its network file.",
      });
    }

    const peerMode = manifest?.peer_policy?.mode;
    checks.push({
      id: "wwaw_peer_policy",
      layer: 1,
      status: peerMode === "closed" ? "pass" : "warn",
      label: peerMode === "closed"
        ? `Closed peer policy (${record.peers.allowedPeers.length} allowed peer origin(s)).`
        : `Peer policy is "${peerMode || "unspecified"}" (recommended: "closed").`,
      summary: peerMode === "closed"
        ? "Restricts which external websites this agent can contact instead of allowing any unknown site."
        : "Allows or doesn't restrict which outside websites this agent can talk to.",
    });
    if (peerMode === "open") {
      findings.push({
        id: "open_peer_policy",
        severity: "medium",
        message: "Allows connections to any arbitrary website instead of an approved list (open peer policy).",
      });
    }

    if (record.bridge?.configured) {
      const bridgeReady = record.bridge.bridgeAgentTools.length > 0;
      checks.push({
        id: "wwaw_bridge",
        layer: 1,
        status: bridgeReady ? "pass" : "warn",
        label: bridgeReady
          ? `Action bridge exposes ${record.bridge.bridgeAgentTools.length} shared action(s).`
          : "Bridge configured, but no shared actions found in bridge/agent-manifest.json.",
        summary: bridgeReady
          ? "Publishes safe read-only tools that other websites' assistants can call."
          : "Has a cross-site bridge configured, though no public shared tools were listed.",
      });
    }

    if (record.llmRouter?.mock) {
      findings.push({
        id: "mock_router",
        severity: "low",
        message: "Set to mock/demo test mode rather than a live AI provider.",
      });
    }
  } else if (record.protocol === PROTOCOLS.A2A) {
    const card = record.raw?.a2aCard;
    const hasSkills = Array.isArray(card?.skills) && card.skills.length > 0;
    checks.push({
      id: "a2a_card_schema",
      layer: 1,
      status: card?.name && card?.url && hasSkills ? "pass" : "warn",
      label: hasSkills
        ? `Valid A2A AgentCard with ${card.skills.length} skill(s).`
        : "A2A AgentCard has no declared skills.",
      summary: hasSkills
        ? "Follows the Agent2Agent business-card format and lists what tasks it can perform."
        : "Agent2Agent card was found, but lists no skills.",
    });
  } else {
    const hasTools = (record.capabilities || []).length > 0;
    checks.push({
      id: "nlweb_mcp_schema",
      layer: 1,
      status: hasTools ? "pass" : "warn",
      label: hasTools
        ? `NLWeb/MCP endpoint exposes ${record.capabilities.length} capability/tool(s).`
        : "No MCP tools or Schema.org capabilities resolved.",
      summary: hasTools
        ? "Exposes structured tools or catalog data that AI assistants can query directly."
        : "No tools or structured site data were returned.",
    });
  }
}

function runLayer2SafetyScan(record, checks, findings) {
  const textSurfaces = [];

  if (record.description) {
    textSurfaces.push({ label: "description", text: record.description });
  }
  const network = record.raw?.network;
  if (Array.isArray(network?.tools)) {
    for (const agent of network.tools) {
      if (agent?.instructions) {
        textSurfaces.push({ label: `agent:${agent.name}.instructions`, text: agent.instructions });
      }
      if (agent?.function?.description) {
        textSurfaces.push({ label: `agent:${agent.name}.description`, text: agent.function.description });
      }
    }
  }
  for (const cap of record.capabilities || []) {
    if (cap.description) {
      textSurfaces.push({ label: `capability:${cap.name}`, text: cap.description });
    }
  }

  let injectionHits = 0;
  let unicodeHits = 0;

  for (const surface of textSurfaces) {
    if (BIDI_AND_STEGO_REGEX.test(surface.text)) {
      unicodeHits++;
      findings.push({
        id: "hidden_unicode",
        severity: "critical",
        message: `Contains hidden invisible Unicode characters in its instructions (${surface.label}), often used to disguise malicious prompts.`,
      });
    }
    for (const rule of INJECTION_PATTERNS) {
      if (rule.regex.test(surface.text)) {
        injectionHits++;
        findings.push({
          id: `${rule.id}@${surface.label}`,
          severity: rule.severity,
          message: rule.message,
        });
      }
    }
  }

  // Check explicit sly_data forwarding in WWAW network definition
  const allowSly = network?.allow?.from_downstream || network?.allow?.to_downstream || network?.sly_data;
  if (allowSly) {
    findings.push({
      id: "sly_data_forwarding",
      severity: "medium",
      message: "Requests permission to share private browser context across agents; review carefully before approving.",
    });
  }

  checks.push({
    id: "instruction_safety_scan",
    layer: 2,
    status: injectionHits === 0 && unicodeHits === 0 ? "pass" : "fail",
    label: injectionHits === 0 && unicodeHits === 0
      ? `Scanned ${textSurfaces.length} public instruction/tool surface(s): no injection or BiDi tricks.`
      : `Detected ${injectionHits + unicodeHits} safety risk(s) across public instructions/descriptions.`,
    summary: injectionHits === 0 && unicodeHits === 0
      ? "Checked all public prompts and tool descriptions for hidden commands trying to steal secrets or hijack your assistant."
      : "Found suspicious instructions that try to override rules, ask for sensitive secrets, or hide text.",
  });
}

function computeVerdictAndScore(checks, findings) {
  let score = 100;
  let hasCritical = false;
  let hasHigh = false;

  for (const f of findings) {
    if (f.severity === "critical") {
      score -= 45;
      hasCritical = true;
    } else if (f.severity === "high") {
      score -= 25;
      hasHigh = true;
    } else if (f.severity === "medium") {
      score -= 12;
    } else if (f.severity === "low") {
      score -= 5;
    }
  }

  for (const c of checks) {
    if (c.status === "warn") score -= 4;
    if (c.status === "fail" && !hasCritical && !hasHigh) score -= 15;
  }

  score = Math.max(0, Math.min(100, score));

  if (hasCritical || score < 50) {
    return { verdict: VERDICTS.BLOCK, score };
  }
  if (hasHigh || findings.some((f) => f.severity === "medium") || score < 85) {
    return { verdict: VERDICTS.CAUTION, score };
  }
  return { verdict: VERDICTS.ALLOW, score };
}

/**
 * Compute deterministic SHA-256 hex fingerprint over a record's public artifacts.
 *
 * @param {object} record
 * @returns {Promise<string | null>}
 */
export async function computeRecordFingerprint(record) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;

  const payload = record._rawStrings
    ? `${record._rawStrings.manifestText || ""}\n---\n${record._rawStrings.networkText || ""}`
    : JSON.stringify({
        id: record.id,
        protocol: record.protocol,
        manifest: record.raw?.manifest || record.raw?.a2aCard || null,
        network: record.raw?.network || null,
      });

  const bytes = new TextEncoder().encode(payload);
  const digest = await subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Generate an exportable Web Crypto ECDSA P-256 keypair for publisher attestation.
 *
 * @returns {Promise<{ publicKeyJwk: JsonWebKey, privateKeyJwk: JsonWebKey, keyId: string }>}
 */
export async function generateSigningKeyPair() {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto subtle API is required.");

  const pair = await subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const publicKeyJwk = await subtle.exportKey("jwk", pair.publicKey);
  const privateKeyJwk = await subtle.exportKey("jwk", pair.privateKey);
  const thumbprint = await subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify({ crv: publicKeyJwk.crv, kty: publicKeyJwk.kty, x: publicKeyJwk.x, y: publicKeyJwk.y })),
  );
  const keyId = Array.from(new Uint8Array(thumbprint).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return { publicKeyJwk, privateKeyJwk, keyId };
}

/**
 * Sign a canonical publisher Trust Attestation over an agent's origin, id, and SHA-256 digest.
 *
 * @param {object} params
 * @param {string} params.agentId - Canonical agent/network URL.
 * @param {string} params.issuer - Publisher origin (e.g. `https://example.com`).
 * @param {string} params.sha256 - SHA-256 digest from `computeRecordFingerprint`.
 * @param {JsonWebKey} params.privateKeyJwk - ECDSA P-256 private key JWK.
 * @param {JsonWebKey} params.publicKeyJwk - ECDSA P-256 public key JWK.
 * @param {string} [params.keyId]
 * @returns {Promise<object>} Signed attestation JSON (`/.well-known/agent-trust.json`).
 */
export async function signTrustAttestation({ agentId, issuer, sha256, privateKeyJwk, publicKeyJwk, keyId = "key-1" }) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("Web Crypto subtle API is required.");

  const claims = {
    version: 1,
    agentId,
    issuer,
    sha256,
    issuedAt: new Date().toISOString(),
  };
  const canonical = JSON.stringify(claims);
  const key = await subtle.importKey(
    "jwk",
    privateKeyJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const sigBuf = await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(canonical),
  );

  return {
    ...claims,
    keyId,
    alg: "ES256",
    publicKeyJwk,
    signature: toBase64Url(new Uint8Array(sigBuf)),
  };
}

/**
 * Verify a publisher Trust Attestation signature and (if supplied) its SHA-256 match.
 *
 * @param {object} attestation
 * @param {string | null} [expectedSha256]
 * @returns {Promise<{ valid: boolean, reason: string }>}
 */
export async function verifyTrustAttestation(attestation, expectedSha256 = null) {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return { valid: false, reason: "Web Crypto unavailable" };
    if (!attestation?.publicKeyJwk || !attestation?.signature) {
      return { valid: false, reason: "Missing publicKeyJwk or signature" };
    }
    if (expectedSha256 && attestation.sha256 !== expectedSha256) {
      return { valid: false, reason: "Attestation SHA-256 does not match live artifact digest" };
    }
    const claims = {
      version: attestation.version,
      agentId: attestation.agentId,
      issuer: attestation.issuer,
      sha256: attestation.sha256,
      issuedAt: attestation.issuedAt,
    };
    const key = await subtle.importKey(
      "jwk",
      attestation.publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const sigBytes = fromBase64Url(attestation.signature);
    const valid = await subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      sigBytes,
      new TextEncoder().encode(JSON.stringify(claims)),
    );
    return { valid, reason: valid ? "Valid ES256 signature" : "Signature mismatch" };
  } catch (err) {
    return { valid: false, reason: err?.message || "Verification error" };
  }
}

function toBase64Url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function stripPrivateRaw(record) {
  const clone = { ...record };
  delete clone._rawStrings;
  return clone;
}
