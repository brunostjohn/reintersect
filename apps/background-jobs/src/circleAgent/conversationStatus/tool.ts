import type { EffectToolFn } from "@reintersect/effect/ai";
import type { FinishedActionOutcome } from "#circleAgent/ledgerTypes";
import type {
  ConversationStatusTurn,
  StatusChoice,
  StatusRefusalReason,
  StatusTarget,
  StatusWriteFailure,
} from "./types.ts";
import { Tool } from "@effect/ai";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { ServerZero } from "@reintersect/zero/server";
import { Effect, Either, Match, Option, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { resolveStatus } from "./choices.ts";
import {
  otherCircleMessage,
  STATUS_ELSEWHERE_NOTE,
  STATUS_HERE_NOTE,
  STATUS_LIMIT,
  STATUS_LIMIT_MESSAGE,
  STATUS_NEEDS_DECISION_MESSAGE,
  STATUS_NOT_FOUND_MESSAGE,
  STATUS_STAYS_NOTE,
  unknownStatusMessage,
} from "./messages.ts";
import { loadStatusTarget } from "./target.ts";
import { requestedConversationId } from "./targetId.ts";
import { CircleAgentStatusTurn, TargetRefusal } from "./types.ts";
import {
  afterStatusChange,
  STATUS_INTERNAL_FAILURE,
  statusChangeRecorded,
  writeStatus,
} from "./write.ts";

export const SetConversationStatus = Tool.make("SetConversationStatus", {
  description: `Change a conversation's status the way a person does with the status picker, as the person asking. Use it only when someone asks you to set or change a conversation's status, such as "mark this done" or "move the pricing one to Doing", never on your own. Leave out conversation for the conversation this request is in. For another conversation in this circle, pass its id from a conversation <Mention> or <Reference> in the request, or from SearchReintersect or GetConversations. When it's a different conversation, this request and your reply may be filed into it after you reply, and the result's note says whether, so never say yourself where the request went. You can change up to ${STATUS_LIMIT} statuses per turn. Then end with Reply in one short sentence that says which conversation now has which status.`,
  parameters: {
    conversation: Schema.optional(
      Schema.String.annotations({
        description:
          "The id of the conversation to change: the id of a conversation <Mention>, the identifier of a conversation <Reference> (post:…), or a search result's id. Leave it out to change the conversation this request is in.",
      }),
    ),
    status: Schema.String.annotations({
      description:
        "The new status: one of the phases discussing, waiting, agreed, decided, doing, done or quiet, or the id of one of this circle's own statuses from <statuses>. Use decided only for a conversation that has a Decision.",
    }),
  },
  success: Schema.Struct({
    changed: Schema.Literal(true).annotations({ description: "The status is now set." }),
    conversationId: Schema.String.annotations({
      description: "The id of the conversation whose status changed.",
    }),
    title: Schema.String.annotations({ description: "The conversation's title." }),
    status: Schema.String.annotations({ description: "The status it has now, as people see it." }),
    note: Schema.String.annotations({
      description: "What happens to this request, to use in your reply.",
    }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [
    CurrentUser,
    PrismaService,
    ServerZero,
    AnalyticsService,
    CircleAgentStatusTurn,
    CircleAgentWriteLedger,
  ],
})
  .annotate(Tool.Title, "Set conversation status")
  .annotate(InvocationStatus, {
    invoking: "Changing a conversation's status",
    invoked: "Changed a conversation's status",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

const refused = (message: string) => new ToolExecutionFailedError({ guidance: message, message });

const targetRefusalMessage = TargetRefusal.$match({
  NotFound: () => STATUS_NOT_FOUND_MESSAGE,
  OtherCircle: ({ circleName }) => otherCircleMessage(circleName),
});

interface StatusRefusalOptions {
  readonly reason: StatusRefusalReason;
  readonly requested: string;
  readonly turn: ConversationStatusTurn;
  readonly target: StatusTarget;
}

const statusRefusalMessage = ({ reason, requested, turn, target }: StatusRefusalOptions) =>
  Match.value(reason).pipe(
    Match.when("needsDecision", () => STATUS_NEEDS_DECISION_MESSAGE),
    Match.when("unknown", () =>
      unknownStatusMessage({
        requested,
        statuses: turn.statuses,
        hasDecision: target.hasDecision,
      }),
    ),
    Match.exhaustive,
  );

interface ChangeStatusOptions {
  readonly turn: ConversationStatusTurn;
  readonly target: StatusTarget;
  readonly choice: StatusChoice;
}

const statusOutcome = (
  failure: Option.Option<StatusWriteFailure>,
  target: StatusTarget,
): FinishedActionOutcome =>
  Option.match(failure, {
    onNone: () => ({
      status: "succeeded",
      targetUrl: Option.none(),
      targetRef: Option.some(target.postId),
      failureCategory: Option.none(),
    }),
    onSome: ({ category }) => ({
      status: "failed",
      targetUrl: Option.none(),
      targetRef: Option.none(),
      failureCategory: Option.some(category),
    }),
  });

const statusNote = (turn: ConversationStatusTurn, target: StatusTarget) => {
  if (target.postId === turn.postId) return STATUS_HERE_NOTE;

  return turn.requestMovable ? STATUS_ELSEWHERE_NOTE : STATUS_STAYS_NOTE;
};

const changedConversation = Effect.fn("circleAgent.conversationStatus.changed")(function* ({
  turn,
  target,
  choice,
}: ChangeStatusOptions) {
  const ledger = yield* CircleAgentWriteLedger;

  const admitted = yield* withSafeToolFailure(
    ledger.admit({ kind: "status", toolName: SetConversationStatus.name }),
  );

  if (Option.isNone(admitted)) return yield* refused(STATUS_LIMIT_MESSAGE);

  const ids = { changeId: createId(), correctionId: createId() };
  const written = yield* writeStatus({ turn, target, choice, ...ids });
  const recorded = yield* withSafeToolFailure(statusChangeRecorded(ids.changeId));
  const failure = recorded
    ? Option.none<StatusWriteFailure>()
    : Option.orElse(written, () => Option.some(STATUS_INTERNAL_FAILURE));

  yield* afterStatusChange({ turn, target, ...ids }).pipe(Effect.when(() => recorded));
  yield* ledger.finish({ actionId: admitted.value, outcome: statusOutcome(failure, target) });
  yield* Effect.annotateCurrentSpan({
    "circle_agent.status_changed": recorded,
    "circle_agent.status_elsewhere": target.postId !== turn.postId,
  });

  return yield* Option.match(failure, {
    onSome: ({ message }) => Effect.fail(refused(message)),
    onNone: () =>
      Effect.succeed({
        changed: true as const,
        conversationId: target.postId,
        title: target.title,
        status: choice.label,
        note: statusNote(turn, target),
      }),
  });
});

export const SetConversationStatusLive = Effect.fn("circleAgent.SetConversationStatusLive")(
  function* ({
    conversation,
    status,
  }: Tool.Parameters<typeof SetConversationStatus>): EffectToolFn<typeof SetConversationStatus> {
    const turn = yield* CircleAgentStatusTurn;
    const member = yield* CurrentUser;

    const postId = requestedConversationId({ conversation, current: turn.postId });
    const target = yield* withSafeToolFailure(loadStatusTarget({ turn, member, postId }));

    if (Either.isLeft(target)) return yield* refused(targetRefusalMessage(target.left));

    const choice = resolveStatus({
      requested: status,
      statuses: turn.statuses,
      hasDecision: target.right.hasDecision,
    });

    if (Either.isLeft(choice)) {
      return yield* refused(
        statusRefusalMessage({
          reason: choice.left,
          requested: status,
          turn,
          target: target.right,
        }),
      );
    }

    return yield* changedConversation({ turn, target: target.right, choice: choice.right });
  },
);
