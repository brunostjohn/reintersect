import type { AppConversationBaseline } from "@reintersect/effect/services";
import type { MessageRefiling } from "@reintersect/zero/mutations";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  APP_CONVERSATION_UPDATED_DELAY,
  APP_STRUCTURE_EVENT_JOB_OPTIONS,
  appConversationUpdatedDeduplication,
  LIVE_APP_INSTALL_STATUSES,
} from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Duration, Effect, Option, Order, pipe, String } from "effect";

export const workspaceHasLiveApp = Effect.fn("appEvents.workspaceHasLiveApp")(function* (
  orgId: string,
) {
  const tx = yield* TransactionService;

  const install = yield* tx.run(
    builder.appInstall
      .where("organizationId", "=", orgId)
      .where("status", "IN", [...LIVE_APP_INSTALL_STATUSES])
      .one(),
  );

  return install !== undefined;
});

interface ScheduleAppMessageFiledOptions {
  readonly teamId: string;
  readonly orgId: string;
  readonly correctionId: string;
  readonly refiled: ReadonlyArray<MessageRefiling>;
}

export const scheduleAppMessageFiled = Effect.fn("appEvents.scheduleMessageFiled")(function* ({
  teamId,
  orgId,
  correctionId,
  refiled,
}: ScheduleAppMessageFiledOptions) {
  const schedule = yield* BackgroundJobs;

  const changes = Array.filter(refiled, ({ fromPostId, toPostId }) => fromPostId !== toPostId);

  if (!Array.isNonEmptyReadonlyArray(changes)) return;

  const live = yield* workspaceHasLiveApp(orgId);

  yield* schedule("emit-app-message-filed-events", {
    payload: { teamId, filing: "corrected", changes },
    idempotencyKey: correctionId,
    ...APP_STRUCTURE_EVENT_JOB_OPTIONS,
  }).pipe(
    defer,
    Effect.when(() => live),
  );
});

interface AppConversationUpdateOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly orgId: string;
}

const conversationBaseline = Effect.fn("appEvents.conversationBaseline")(function* ({
  teamId,
  postId,
}: Omit<AppConversationUpdateOptions, "orgId">) {
  const tx = yield* TransactionService;

  const card = yield* tx.run(
    builder.conversationCard
      .where("id", "=", postId)
      .where("teamId", "=", teamId)
      .related("circleStatus")
      .related("members", (member) => member.where("waitingOn", "=", true))
      .one(),
  );

  return Option.map(
    Option.fromNullable(card),
    (row): AppConversationBaseline => ({
      title: row.titleText,
      line: row.whereStands ?? null,
      phase: row.phase,
      label: row.circleStatus?.label ?? null,
      waitingOn: Array.sort(
        Array.map(row.members, ({ memberId }) => memberId),
        Order.string,
      ),
    }),
  );
});

export const withAppConversationUpdate =
  ({ teamId, postId, orgId }: AppConversationUpdateOptions) =>
  <A, E, R>(change: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const schedule = yield* BackgroundJobs;

      const live = yield* workspaceHasLiveApp(orgId);
      const before = yield* Effect.if(live, {
        onTrue: () => conversationBaseline({ teamId, postId }),
        onFalse: () => Effect.succeed(Option.none<AppConversationBaseline>()),
      });
      const result = yield* change;

      yield* Effect.transposeMapOption(before, (baseline) =>
        schedule("emit-app-conversation-updated-events", {
          payload: { teamId, postId, baseline },
          delay: Duration.toMillis(APP_CONVERSATION_UPDATED_DELAY),
          deduplication: appConversationUpdatedDeduplication(postId),
          ...APP_STRUCTURE_EVENT_JOB_OPTIONS,
        }).pipe(defer),
      );

      return result;
    });

interface ScheduleAppConversationAgreedOptions {
  readonly teamId: string;
  readonly orgId: string;
  readonly postId: string;
  readonly correctionId: string;
  readonly statement: string | null;
  readonly sourceMessageIds: ReadonlyArray<string>;
  readonly revision: number;
}

export const scheduleAppConversationAgreed = Effect.fn("appEvents.scheduleConversationAgreed")(
  function* ({
    teamId,
    orgId,
    postId,
    correctionId,
    statement,
    sourceMessageIds,
    revision,
  }: ScheduleAppConversationAgreedOptions) {
    const schedule = yield* BackgroundJobs;

    const agreed = pipe(
      Option.fromNullable(statement),
      Option.map(String.trim),
      Option.filter(String.isNonEmpty),
    );

    if (Option.isNone(agreed)) return;

    const live = yield* workspaceHasLiveApp(orgId);

    yield* schedule("emit-app-conversation-agreed-events", {
      payload: {
        teamId,
        postId,
        statement: agreed.value,
        sourceMessageIds: Array.dedupe(sourceMessageIds),
        source: "person",
        revision,
      },
      idempotencyKey: correctionId,
      ...APP_STRUCTURE_EVENT_JOB_OPTIONS,
    }).pipe(
      defer,
      Effect.when(() => live),
    );
  },
);
