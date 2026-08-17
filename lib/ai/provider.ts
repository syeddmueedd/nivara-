/**
 * Vision provider abstraction.
 *
 * Everything above this interface — the orchestration, the schema validation,
 * the database writes — is provider-agnostic. Swapping Anthropic for another
 * vision API means writing one file that implements `VisionProvider`.
 *
 * Implementations MUST NOT include the API key in any thrown message, returned
 * value or log line. `VisionProviderError` messages are surfaced to the client,
 * so they carry a code and a short human-safe sentence, never a provider body.
 */

export type VisionProviderErrorCode =
  | "not_configured"
  | "timeout"
  | "rate_limited"
  | "provider_error"
  | "invalid_response";

export class VisionProviderError extends Error {
  readonly code: VisionProviderErrorCode;

  constructor(code: VisionProviderErrorCode, message: string) {
    super(message);
    this.name = "VisionProviderError";
    this.code = code;
  }
}

export type VisionProviderInput = {
  image: {
    /** Base64-encoded bytes. The image is fetched server-side via a signed URL. */
    base64: string;
    mediaType: string;
  };
  /** Optional citizen-supplied context. Treated as untrusted text. */
  description?: string | null;
  landmark?: string | null;
  timeoutMs?: number;
};

export type VisionProviderResponse = {
  /** Whatever the provider returned — an object for tool use, else raw text. */
  raw: unknown;
  model: string;
  modelVersion: string | null;
};

export interface VisionProvider {
  readonly id: string;
  /** False when the key or model is absent. Never throws, never reads at import time. */
  isConfigured(): boolean;
  analyse(input: VisionProviderInput): Promise<VisionProviderResponse>;
}

export const DEFAULT_ANALYSIS_TIMEOUT_MS = 45_000;
