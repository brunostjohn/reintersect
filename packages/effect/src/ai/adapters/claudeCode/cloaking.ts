import type { CloakingConfig } from "#ai/adapters/claudeCode/types";
import type { AllPossibleModelAuthTypesWithIgnoredDBAKeys } from "#types/modelAuth";
import { Effect } from "effect";
import { DEFAULT_CLI_VERSION, DEFAULT_ENTRYPOINT } from "#ai/adapters/claudeCode/constants";
import { getSessionId } from "#ai/adapters/claudeCode/sessionId";
import {
  buildUserId,
  extractApiKey,
  generateBillingHeader,
  hashApiKey,
  isBillingHeaderBlock,
  isPrefixBlock,
} from "#ai/adapters/claudeCode/utils";

/**
 * Apply Claude Code cloaking to the request body.
 *
 * Supports two modes:
 * 1. OpenAI-compatible clients: Injects billing header, prefix, and metadata
 * 2. Claude Code CLI clients: Detects existing prefix/billing header, avoids duplication
 *
 * Always injects metadata.user_id (since external clients don't have the auth2api device_id).
 */
export interface CloakingOptions {
  body?: any;
  request: Request;
  account: AllPossibleModelAuthTypesWithIgnoredDBAKeys<"AnthropicClaudeCode">;
  cloaking: CloakingConfig;
}

export const applyCloaking = Effect.fn("applyCloaking")(function* (options: CloakingOptions) {
  const { request, account, cloaking } = options;
  const body = structuredClone(options.body ?? request.body);
  const cliVersion = cloaking["cli-version"] || DEFAULT_CLI_VERSION;
  const entrypoint = cloaking.entrypoint || DEFAULT_ENTRYPOINT;

  // --- System prompt injection ---
  // Ensures billing header and CLI prefix are present in the system blocks.
  // Claude Code CLI clients may already include these; if so, keep the originals.
  // For OpenAI-compatible clients we generate them from scratch.

  const existingSystem = body.system || [];
  const remaining: any[] = Array.isArray(existingSystem)
    ? [...existingSystem]
    : [{ type: "text", text: existingSystem }];

  // Extract existing billing header and prefix if present, removing them from remaining
  const billingIdx = remaining.findIndex(isBillingHeaderBlock);
  const billingBlock =
    billingIdx >= 0
      ? remaining.splice(billingIdx, 1)[0]
      : {
          type: "text",
          text: generateBillingHeader(body.messages || [], cliVersion, entrypoint),
        };

  const prefixIdx = remaining.findIndex(isPrefixBlock);
  const prefixBlock =
    prefixIdx >= 0
      ? remaining.splice(prefixIdx, 1)[0]
      : {
          type: "text",
          text: "You are Claude Code, Anthropic's official CLI for Claude.",
          cache_control: { type: "ephemeral" },
        };

  // Reassemble: billing header (pos 0), prefix (pos 1), then the rest
  body.system = [billingBlock, prefixBlock, ...remaining];

  // --- Metadata injection ---
  // metadata.user_id identifies the device, account, and session to the upstream API.
  // Claude Code CLI clients may pass a session ID header; otherwise we derive one
  // from the downstream API key so each user gets a stable, rotating session.

  const apiKeyHash = hashApiKey(extractApiKey(request.headers));

  let sessionID = request.headers.get("x-claude-code-session-id");
  sessionID = typeof sessionID === "string" ? sessionID : yield* getSessionId(apiKeyHash);

  if (!body.metadata) body.metadata = {};

  body.metadata.user_id = buildUserId(account.deviceId, account?.accountId ?? "", sessionID);

  return body;
});
