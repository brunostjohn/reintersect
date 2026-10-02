import type { HarnessSandboxSession } from "@reintersect/effect/services";
import { createHash } from "node:crypto";
import { createCredentialRequestTransformation } from "@ai-sdk/harness/utils";
import { HarnessCredentialBrokerError } from "@reintersect/effect/services";
import {
  agentRecallTokenHash,
  backendUrl,
  logAndIgnoreFailure,
  newAgentRecallToken,
} from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Redacted } from "effect";
import { HarnessSessions } from "#services/harnessSessions";
import { HARNESS_ROOT } from "./harnessPaths";
import { HARNESS_TURN_CAP } from "./harnessTurnCap";

const RECALL_TOKEN_LIFETIME = Duration.sum(HARNESS_TURN_CAP, Duration.minutes(10));
const RECALL_BROKER_BUDGET = Duration.seconds(15);
const RECALL_RULE_FAILED = "The sandbox could not install the memory recall rule";

const RECALL_API_URL = backendUrl.replace(/\/+$/u, "");

export const recallPlaceholder = (harnessSessionId: string) =>
  `aisdkhc_${createHash("sha256").update(`reintersect-recall:${harnessSessionId}`).digest("base64url")}`;

export const recallEnvironment = (harnessSessionId: string) => ({
  REINTERSECT_AGENT_RECALL_ONLY: "1",
  REINTERSECT_API_URL: RECALL_API_URL,
  REINTERSECT_API_KEY: recallPlaceholder(harnessSessionId),
  REINTERSECT_AGENT_HOME: `${HARNESS_ROOT}/memory`,
});

export interface BrokerRecallTokenOptions {
  readonly harnessSandbox: HarnessSandboxSession;
  readonly conversationId: string;
  readonly memberId: string;
  readonly harnessSessionId: string;
}

export const brokerRecallToken = Effect.fn("harness.brokerRecallToken")(function* ({
  harnessSandbox,
  conversationId,
  memberId,
  harnessSessionId,
}: BrokerRecallTokenOptions) {
  const sessions = yield* HarnessSessions;

  const placeholder = recallPlaceholder(harnessSessionId);
  const token = yield* newAgentRecallToken;
  const now = yield* Clock.currentTimeMillis;
  const rule = createCredentialRequestTransformation({
    matchUrl: `${RECALL_API_URL}/mcp`,
    matchHeaders: { authorization: `Bearer ${placeholder}` },
    transformHeaders: { authorization: `Bearer ${Redacted.value(token)}` },
  });

  yield* sessions
    .issueRecallToken({
      conversationId,
      memberId,
      tokenHash: agentRecallTokenHash(Redacted.value(token)),
      expiresAt: new Date(now + Duration.toMillis(RECALL_TOKEN_LIFETIME)),
    })
    .pipe(
      Effect.zipRight(
        Effect.tryPromise({
          try: () => Promise.resolve(harnessSandbox.session.addRequestTransformations?.([rule])),
          catch: () => new HarnessCredentialBrokerError({ message: RECALL_RULE_FAILED }),
        }),
      ),
      Effect.timeout(RECALL_BROKER_BUDGET),
      logAndIgnoreFailure({
        label: "Failed to broker the memory recall token",
        context: { conversationId },
      }),
    );

  return placeholder;
});
