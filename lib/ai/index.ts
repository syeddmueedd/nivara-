import { anthropicVisionProvider } from "./anthropic";
import type { VisionProvider } from "./provider";

/**
 * Provider registry.
 *
 * Add an implementation here and set AI_VISION_PROVIDER in .env.local to switch.
 * Nothing outside this file knows which provider is in use.
 */
const PROVIDERS: Record<string, VisionProvider> = {
  anthropic: anthropicVisionProvider,
};

export const DEFAULT_PROVIDER_ID = "anthropic";

export function getVisionProvider(): VisionProvider {
  const requested = process.env.AI_VISION_PROVIDER?.trim() || DEFAULT_PROVIDER_ID;
  return PROVIDERS[requested] ?? PROVIDERS[DEFAULT_PROVIDER_ID];
}

export * from "./provider";
export * from "./schema";
