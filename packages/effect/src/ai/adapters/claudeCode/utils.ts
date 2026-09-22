import type { JsonObject } from "#ai/adapters/claudeCode/types";
import { createHash } from "node:crypto";
import { Array, Duration, Effect, Option, pipe, Random } from "effect";
import {
  AGENT_SDK_SYSTEM_PROMPT,
  BILLING_HEADER_PREFIX,
  CCH_PLACEHOLDER,
  CLAUDE_CODE_ENTRYPOINT,
  CLAUDE_CODE_VERSION,
  FINGERPRINT_SALT,
  SESSION_TTL_MAX,
  SESSION_TTL_MIN,
} from "#ai/adapters/claudeCode/constants";

const FINGERPRINT_INDICES = [4, 7, 20];
const DEVICE_ID_PATTERN = /^[0-9a-f]{64}$/u;
const ACCOUNT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const BILLING_TEXT_PATTERN = new RegExp(
  `^${BILLING_HEADER_PREFIX}cc_version=${CLAUDE_CODE_VERSION.replaceAll(".", "\\.")}\\.[0-9a-f]{3}; cc_entrypoint=${CLAUDE_CODE_ENTRYPOINT}; cch=[0-9a-f]{5};$`,
  "u",
);

export const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const systemBlocks = (body: JsonObject): ReadonlyArray<unknown> =>
  Array.isArray(body.system) ? body.system : [];

export const firstUserPromptText = (messages: unknown) => {
  if (!Array.isArray(messages)) return "";

  const firstUserMessage = messages.find(
    (message) => isJsonObject(message) && message.role === "user",
  );

  if (!isJsonObject(firstUserMessage)) return "";
  if (typeof firstUserMessage.content === "string") return firstUserMessage.content;
  if (!Array.isArray(firstUserMessage.content)) return "";

  return pipe(
    firstUserMessage.content,
    Array.filterMap((block) =>
      isJsonObject(block) && block.type === "text" && typeof block.text === "string"
        ? Option.some(block.text)
        : Option.none(),
    ),
    Array.head,
    Option.getOrElse(() => ""),
  );
};

export const claudeCodeVersionFingerprint = (promptText: string) => {
  const selected = pipe(
    FINGERPRINT_INDICES,
    Array.map((index) => promptText[index] || "0"),
    Array.join(""),
  );

  return createHash("sha256")
    .update(`${FINGERPRINT_SALT}${selected}${CLAUDE_CODE_VERSION}`)
    .digest("hex")
    .slice(0, 3);
};

export const buildBillingHeaderText = (messages: unknown) => {
  const fingerprint = claudeCodeVersionFingerprint(firstUserPromptText(messages));

  return `${BILLING_HEADER_PREFIX}cc_version=${CLAUDE_CODE_VERSION}.${fingerprint}; cc_entrypoint=${CLAUDE_CODE_ENTRYPOINT}; ${CCH_PLACEHOLDER};`;
};

const isTextOnlyBlock = (value: unknown): value is { type: string; text: string } => {
  if (!isJsonObject(value)) return false;

  const keys = Object.keys(value);

  return (
    keys.length === 2 &&
    keys.includes("type") &&
    keys.includes("text") &&
    value.type === "text" &&
    typeof value.text === "string"
  );
};

export const hasCanonicalCompatibilityPrefix = (system: ReadonlyArray<unknown>) => {
  const [billing, agentSdk] = system;

  return (
    isTextOnlyBlock(billing) &&
    BILLING_TEXT_PATTERN.test(billing.text) &&
    isTextOnlyBlock(agentSdk) &&
    agentSdk.text === AGENT_SDK_SYSTEM_PROMPT
  );
};

export interface IdentityUserIdOptions {
  accountId: string | null;
  deviceId: string;
  sessionId: string;
}

export const buildIdentityUserId = ({ accountId, deviceId, sessionId }: IdentityUserIdOptions) =>
  Option.fromNullable(accountId).pipe(
    Option.filter(
      (account) =>
        ACCOUNT_ID_PATTERN.test(account) &&
        DEVICE_ID_PATTERN.test(deviceId) &&
        sessionId.length > 0,
    ),
    Option.map((account) =>
      JSON.stringify({ device_id: deviceId, account_uuid: account, session_id: sessionId }),
    ),
  );

export const randomTTL = Effect.gen(function* () {
  const seconds = yield* Random.nextRange(
    Duration.toSeconds(SESSION_TTL_MIN),
    Duration.toSeconds(SESSION_TTL_MAX),
  );

  return Duration.seconds(Math.round(seconds));
});
