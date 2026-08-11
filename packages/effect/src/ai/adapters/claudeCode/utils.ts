import { createHash } from "node:crypto";
import { Duration } from "effect";
import {
  COMPACT_BETA,
  FINGERPRINT_SALT,
  SESSION_TTL_MAX,
  SESSION_TTL_MIN,
} from "#ai/adapters/claudeCode/constants";

export function extractApiKey(headers: Headers): string {
  const authorization = headers.get("Authorization");
  const xApiKey = headers.get("x-api-key");

  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice(7);
  }

  if (typeof xApiKey === "string") {
    return xApiKey;
  }

  return "";
}

export function hashApiKey(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex");
}

export function inferredBetasFromBody(body: any): string[] {
  const edits = body?.context_management?.edits;
  if (Array.isArray(edits) && edits.some((edit: any) => edit?.type === "compact_20260112")) {
    return [COMPACT_BETA];
  }
  return [];
}

function extractFirstUserMessageText(messages: any[]): string {
  if (!Array.isArray(messages)) return "";
  const first = messages.find((m: any) => m.role === "user");
  if (!first) return "";
  if (typeof first.content === "string") return first.content;
  if (Array.isArray(first.content)) {
    const textBlock = first.content.find((b: any) => b.type === "text");
    if (textBlock) return textBlock.text || "";
  }
  return "";
}

function computeFingerprint(messageText: string, version: string): string {
  const indices = [4, 7, 20];
  const chars = indices.map((i) => messageText[i] || "0").join("");
  const input = `${FINGERPRINT_SALT}${chars}${version}`;
  return createHash("sha256").update(input).digest("hex").slice(0, 3);
}

export function generateBillingHeader(
  messages: any[],
  version: string,
  entrypoint: string,
  workload?: string,
): string {
  const msgText = extractFirstUserMessageText(messages);
  const fp = computeFingerprint(msgText, version);

  // cc_workload: optional workload tag (e.g., for cron-initiated requests)
  const workloadPair = workload ? ` cc_workload=${workload};` : "";

  return `x-anthropic-billing-header: cc_version=${version}.${fp}; cc_entrypoint=${entrypoint};${workloadPair}`;
}

/**
 * Build metadata.user_id — JSON-stringified object matching real Claude Code.
 *
 * - device_id: fixed per auth2api instance (one "installation")
 * - account_uuid: fixed per OAuth account
 * - session_id: varies per API key (each downstream user = separate CLI session)
 */
export function buildUserId(deviceId: string, accountUuid: string, sessionId: string): string {
  return JSON.stringify({
    device_id: deviceId,
    account_uuid: accountUuid,
    session_id: sessionId,
  });
}

/** Checks if system block is a billing header */
export function isBillingHeaderBlock(block: any): boolean {
  return typeof block.text === "string" && block.text.includes("x-anthropic-billing-header");
}

/** Checks if system block is the CLI prefix */
export function isPrefixBlock(block: any): boolean {
  return typeof block.text === "string" && block.text.includes("You are Claude Code");
}

export function randomTTL(): Duration.Duration {
  const minimum = Duration.toSeconds(SESSION_TTL_MIN);
  const maximum = Duration.toSeconds(SESSION_TTL_MAX);
  return Duration.seconds(Math.round(minimum + Math.random() * (maximum - minimum)));
}
