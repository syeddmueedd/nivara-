import { assertServerOnly } from "@/lib/env";
import { ANALYSIS_TOOL, SYSTEM_PROMPT, buildUserPrompt } from "./prompt";
import {
  DEFAULT_ANALYSIS_TIMEOUT_MS,
  VisionProviderError,
  type VisionProvider,
  type VisionProviderInput,
  type VisionProviderResponse,
} from "./provider";

const API_URL = "https://api.anthropic.com/v1/messages";
const API_VERSION = "2023-06-01";

/**
 * Default model. Override with ANTHROPIC_VISION_MODEL in .env.local to pin an
 * exact snapshot. If the account cannot use this id the provider surfaces the
 * API's own "model not found" message, which is safe to show.
 */
const DEFAULT_MODEL = "claude-sonnet-4-5";

const MAX_TOKENS = 1024;

function apiKey(): string | null {
  // Read lazily, never at module load — the build must not need this to exist.
  const value = process.env.ANTHROPIC_API_KEY?.trim();
  return value ? value : null;
}

function modelId(): string {
  return process.env.ANTHROPIC_VISION_MODEL?.trim() || DEFAULT_MODEL;
}

/**
 * Anthropic vision provider.
 *
 * The key is read from the server-only environment at call time and used only
 * as a request header. It is never returned, never logged, and never
 * interpolated into an error message.
 */
export const anthropicVisionProvider: VisionProvider = {
  id: "anthropic",

  isConfigured() {
    return apiKey() !== null;
  },

  async analyse(input: VisionProviderInput): Promise<VisionProviderResponse> {
    assertServerOnly("lib/ai/anthropic");

    const key = apiKey();
    if (!key) {
      throw new VisionProviderError(
        "not_configured",
        "The vision provider is not configured on this server.",
      );
    }

    const model = modelId();
    const body = {
      model,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      tools: [ANALYSIS_TOOL],
      tool_choice: { type: "tool", name: ANALYSIS_TOOL.name },
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: input.image.mediaType,
                data: input.image.base64,
              },
            },
            {
              type: "text",
              text: buildUserPrompt(input.description, input.landmark),
            },
          ],
        },
      ],
    };

    let response: Response;
    try {
      response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": key,
          "anthropic-version": API_VERSION,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(input.timeoutMs ?? DEFAULT_ANALYSIS_TIMEOUT_MS),
      });
    } catch (cause) {
      const name = cause instanceof Error ? cause.name : "";
      if (name === "TimeoutError" || name === "AbortError") {
        throw new VisionProviderError(
          "timeout",
          "The vision provider did not respond in time.",
        );
      }
      throw new VisionProviderError(
        "provider_error",
        "Could not reach the vision provider.",
      );
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new VisionProviderError(
          "rate_limited",
          "The vision provider is rate limiting requests. Try again shortly.",
        );
      }
      throw new VisionProviderError(
        "provider_error",
        `The vision provider returned an error (HTTP ${response.status}). ${await safeErrorSummary(response)}`.trim(),
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new VisionProviderError(
        "invalid_response",
        "The vision provider returned a response that was not JSON.",
      );
    }

    return {
      raw: extractToolInput(payload),
      model,
      modelVersion: readString(payload, "id"),
    };
  },
};

/**
 * Pull the tool call's input out of the response.
 *
 * Falls back to concatenated text blocks so a provider that ignored the tool
 * still reaches the schema validator (which will reject it cleanly) rather than
 * throwing something opaque here.
 */
function extractToolInput(payload: unknown): unknown {
  if (!payload || typeof payload !== "object") return null;
  const content = (payload as { content?: unknown }).content;
  if (!Array.isArray(content)) return null;

  for (const block of content) {
    if (
      block &&
      typeof block === "object" &&
      (block as { type?: unknown }).type === "tool_use" &&
      (block as { name?: unknown }).name === ANALYSIS_TOOL.name
    ) {
      return (block as { input?: unknown }).input ?? null;
    }
  }

  const text = content
    .filter(
      (block): block is { type: "text"; text: string } =>
        Boolean(block) &&
        typeof block === "object" &&
        (block as { type?: unknown }).type === "text" &&
        typeof (block as { text?: unknown }).text === "string",
    )
    .map((block) => block.text)
    .join("\n")
    .trim();

  return text || null;
}

/** A short, key-free summary of an error body — used only for operator context. */
async function safeErrorSummary(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    const message =
      body &&
      typeof body === "object" &&
      typeof (body as { error?: { message?: unknown } }).error?.message === "string"
        ? ((body as { error: { message: string } }).error.message satisfies string)
        : "";
    return message ? message.slice(0, 200) : "";
  } catch {
    return "";
  }
}

function readString(payload: unknown, key: string): string | null {
  if (!payload || typeof payload !== "object") return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}
