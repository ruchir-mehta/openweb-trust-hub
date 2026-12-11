export {
  PROTOCOLS,
  parseHttpUrl,
  resolveTargetParts,
  buildCandidateEndpoints,
  fetchPublicJson,
  fetchPublicText,
} from "./protocols.js";

export {
  normalizeWwawAgent,
  normalizeA2aAgent,
  normalizeNlwebAgent,
  a2aCardToWwawAdapter,
  nlwebToWwawAdapter,
  wwawToA2aCard,
  sanitizeIdentifier,
} from "./adapters.js";

export {
  probeAgentEndpoint,
  probeMcpEndpoint,
  extractSchemaOrgFromHtml,
  AgentDirectory,
} from "./discovery.js";

export {
  VERDICTS,
  verifyAgentTrust,
  computeRecordFingerprint,
  generateSigningKeyPair,
  signTrustAttestation,
  verifyTrustAttestation,
} from "./trust.js";

export {
  LocalPinStore,
  wrapConsent,
  wrapLinkResolver,
} from "./consent-guard.js";

export {
  AgentTrustCard,
  registerTrustCardElement,
} from "./trust-card.js";
