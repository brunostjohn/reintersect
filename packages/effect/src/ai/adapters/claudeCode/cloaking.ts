import type { ClaudeCodeAccount, JsonObject } from "#ai/adapters/claudeCode/types";
import { Array, Option } from "effect";
import { AGENT_SDK_SYSTEM_PROMPT } from "#ai/adapters/claudeCode/constants";
import {
  buildBillingHeaderText,
  buildIdentityUserId,
  hasCanonicalCompatibilityPrefix,
  isJsonObject,
  systemBlocks,
} from "#ai/adapters/claudeCode/utils";

export interface ApplyCloakingOptions {
  account: ClaudeCodeAccount;
  body: JsonObject;
  sessionId: string;
}

export const applyCloaking = ({ account, body, sessionId }: ApplyCloakingOptions) => {
  const system = systemBlocks(body);
  const application = hasCanonicalCompatibilityPrefix(system) ? Array.drop(system, 2) : system;

  const cloaked: JsonObject = {
    ...body,
    system: [
      { type: "text", text: buildBillingHeaderText(body.messages) },
      { type: "text", text: AGENT_SDK_SYSTEM_PROMPT },
      ...application,
    ],
  };

  return Option.match(
    buildIdentityUserId({ accountId: account.accountId, deviceId: account.deviceId, sessionId }),
    {
      onNone: () => cloaked,
      onSome: (userId): JsonObject => ({
        ...cloaked,
        metadata: { ...(isJsonObject(body.metadata) ? body.metadata : {}), user_id: userId },
      }),
    },
  );
};
