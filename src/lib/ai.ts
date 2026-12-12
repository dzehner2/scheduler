import Anthropic from "@anthropic-ai/sdk";

/**
 * Shared Claude setup for Landline's AI helpers (vibe designer and invitation writer).
 * Everything AI is optional: with no ANTHROPIC_API_KEY the app falls back to its
 * built-in vibes and templates.
 */
export const AI_MODEL = "claude-opus-5-5";

export const aiEnabled = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

export const aiClient = () => new Anthropic({ timeout: 45_000, maxRetries: 1 });

export function logAiError(where: string, err: unknown) {
  if (err instanceof Anthropic.RateLimitError) console.error(`${where}: rate limited`);
  else if (err instanceof Anthropic.AuthenticationError) console.error(`${where}: the Anthropic key was rejected`);
  else if (err instanceof Anthropic.APIError) console.error(`${where}: API error ${err.status}`, err.message);
  else console.error(`${where} failed`, err);
}
