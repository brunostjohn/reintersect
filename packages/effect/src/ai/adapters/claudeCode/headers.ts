import type { CloakingConfig } from "#ai/adapters/claudeCode/types";
import { Effect } from "effect";
import {
  DEFAULT_CLI_VERSION,
  DEFAULT_ENTRYPOINT,
  OAUTH_BETA,
} from "#ai/adapters/claudeCode/constants";
import { getSessionId } from "#ai/adapters/claudeCode/sessionId";

/**
 * Dynamic Anthropic-Beta construction — mirrors Claude Code's utils/betas.ts
 * getAllModelBetas(). Real Claude Code sends different betas per model.
 */
function buildBetaHeader(model: string, structured: boolean): string {
  const isHaiku = model.includes("haiku");

  if (isHaiku) {
    if (structured) {
      return "oauth-2025-04-20,interleaved-thinking-2025-05-14,redact-thinking-2026-02-12,context-management-2025-06-27,prompt-caching-scope-2026-01-05,structured-outputs-2025-12-15";
    }
    return "oauth-2025-04-20,interleaved-thinking-2025-05-14,redact-thinking-2026-02-12,context-management-2025-06-27,prompt-caching-scope-2026-01-05,claude-code-20250219";
  }

  if (structured) {
    return "claude-code-20250219,oauth-2025-04-20,interleaved-thinking-2025-05-14,redact-thinking-2026-02-12,context-management-2025-06-27,prompt-caching-scope-2026-01-05,advanced-tool-use-2025-11-20,effort-2025-11-24,structured-outputs-2025-12-15";
  }

  return "claude-code-20250219,oauth-2025-04-20,interleaved-thinking-2025-05-14,redact-thinking-2026-02-12,context-management-2025-06-27,prompt-caching-scope-2026-01-05,advanced-tool-use-2025-11-20,effort-2025-11-24";
}

export function extractPassthroughHeaders(headers: Headers): Record<string, string> | undefined {
  const userAgent = headers.get("user-agent") || "";
  if (typeof userAgent !== "string" || !userAgent.toLowerCase().startsWith("claude-cli")) {
    return undefined;
  }
  const passthrough: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.startsWith("anthropic") && typeof value === "string") {
      passthrough[key] = value;
    }
  }
  const sessionID = headers.get("x-claude-code-session-id");
  if (typeof sessionID === "string") {
    passthrough["X-Claude-Code-Session-Id"] = sessionID;
  }
  return passthrough;
}

// biome-ignore lint/complexity/useMaxParams: for now
export const buildHeaders = Effect.fn("buildHeaders")(function* (
  token: string,
  stream: boolean,
  timeoutMs: number,
  model: string,
  cloaking: CloakingConfig,
  apiKeyHash?: string,
  structured?: boolean,
  extraHeaders?: Record<string, string>,
  inferredBetas: string[] = [],
) {
  const cliVersion = cloaking["cli-version"] || DEFAULT_CLI_VERSION;
  const entrypoint = cloaking.entrypoint || DEFAULT_ENTRYPOINT;
  const sessionID = yield* getSessionId(apiKeyHash || "default");

  // Header casing from mitmproxy capture of real Claude Code CLI:
  // - anthropic-*, x-app, x-client-request-id: lowercase
  // - Everything else: capitalized
  const headers: Record<string, string> = {
    // Capitalized headers
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
    "User-Agent": `claude-cli/${cliVersion} (external, ${entrypoint})`,
    "X-Claude-Code-Session-Id": sessionID,
    "X-Stainless-Lang": "js",
    "X-Stainless-Package-Version": "0.74.0",
    "X-Stainless-Runtime": "node",
    "X-Stainless-Runtime-Version": "v22.13.0",
    "X-Stainless-Arch": "arm64",
    "X-Stainless-Os": "Linux",
    "X-Stainless-Timeout": String(Math.max(1, Math.ceil(timeoutMs / 1000))),
    "X-Stainless-Retry-Count": "0",
    Accept: stream ? "text/event-stream" : "application/json",
    // Lowercase headers
    "anthropic-dangerous-direct-browser-access": "true",
    "anthropic-version": "2023-06-01",
    "x-app": "cli",
    "x-client-request-id": crypto.randomUUID(),
  };

  // Override with extra headers (e.g. anthropic-* from claude-cli clients)
  if (extraHeaders) {
    Object.assign(headers, extraHeaders);
  }

  const beta = headers["anthropic-beta"];

  if (typeof beta === "string") {
    const betas = beta
      .split(",")
      .map((b) => b.trim())
      .filter(Boolean);
    if (!betas.includes(OAUTH_BETA)) {
      betas.unshift(OAUTH_BETA);
    }
    betas.push(...inferredBetas);
    headers["anthropic-beta"] = [...new Set(betas)].join(",");
  } else {
    headers["anthropic-beta"] = [
      ...new Set([...buildBetaHeader(model, !!structured).split(","), ...inferredBetas]),
    ].join(",");
  }

  return headers;
});
