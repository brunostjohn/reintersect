import type {
  AgentCodingBranchPushRefusal,
  BackendAnalyticsEventProperties,
} from "@reintersect/effect/services";
import type {
  CodingActionableError,
  CodingErrorCode,
  CodingGithubUnavailableError,
  CodingProtectedBranchError,
} from "#ai/tools/coding/errors";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Match } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";

type BranchPushedProperties = Omit<
  BackendAnalyticsEventProperties["agent_coding_branch_pushed"],
  "conversation_id"
>;

type BranchPushRefusedProperties = Omit<
  BackendAnalyticsEventProperties["agent_coding_branch_push_refused"],
  "conversation_id"
>;

type PushRefusalCause =
  | CodingActionableError
  | CodingProtectedBranchError
  | CodingGithubUnavailableError
  | { readonly _tag: string };

const actionableRefusal = (code: CodingErrorCode): AgentCodingBranchPushRefusal =>
  Match.value(code).pipe(
    Match.when("BRANCH_MOVED", () => "moved" as const),
    Match.when("COMMIT_ATTRIBUTION_MISSING", () => "attribution" as const),
    Match.when("PROTECTED_BRANCH", () => "protected" as const),
    Match.when("WORKFLOWS_PERMISSION_MISSING", () => "workflows" as const),
    Match.when("PUSH_REJECTED", () => "rejected" as const),
    Match.when("SECRET_FILES", () => "secret_files" as const),
    Match.orElse(() => "environment" as const),
  );

export const pushRefusalReason = Match.type<PushRefusalCause>().pipe(
  Match.tag("CodingActionableError", ({ code }) => actionableRefusal(code)),
  Match.tag("CodingProtectedBranchError", (): AgentCodingBranchPushRefusal => "protected"),
  Match.tag("CodingGithubUnavailableError", (): AgentCodingBranchPushRefusal => "github"),
  Match.orElse((): AgentCodingBranchPushRefusal => "environment"),
);

const pushAnalytics = Effect.gen(function* () {
  const analytics = yield* AnalyticsService;
  const { memberId, orgId, userId } = yield* CurrentUser;
  const { conversationId } = yield* CodingConversationContext;

  return { session: analytics.forSubject({ memberId, orgId, userId }), conversationId };
});

const ignoreAnalyticsFailure = Effect.catchAllCause((cause) =>
  Effect.logWarning("Failed to record analytics for a branch push", { cause }),
);

export const captureBranchPushed = Effect.fn("codingWorkspace.captureBranchPushed")(function* (
  properties: BranchPushedProperties,
) {
  const { session, conversationId } = yield* pushAnalytics;

  yield* session.capture("agent_coding_branch_pushed", {
    ...properties,
    conversation_id: conversationId,
  });
}, ignoreAnalyticsFailure);

export const captureBranchPushRefused = Effect.fn("codingWorkspace.captureBranchPushRefused")(
  function* (properties: BranchPushRefusedProperties) {
    const { session, conversationId } = yield* pushAnalytics;

    yield* session.capture("agent_coding_branch_push_refused", {
      ...properties,
      conversation_id: conversationId,
    });
  },
  ignoreAnalyticsFailure,
);
