import type {
  AppConversationAgreement,
  AppConversationSnapshot,
} from "@reintersect/effect/services";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { AppMessageFiledPayload } from "./schemas";
import type { AppCardEventsOptions, KeyedAppEvent } from "./types";
import { PrismaService } from "@reintersect/database";
import {
  appConversationBaseline,
  changedConversationFields,
  LIVE_APP_INSTALL_STATUSES,
  loadAppConversationSnapshots,
} from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { CircleChatScheduling } from "#circleChat/scheduling";

const workspaceHasLiveApp = Effect.fn("appEvents.workspaceHasLiveApp")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const install = yield* db.appInstall.findFirst({
    where: { organizationId, status: { in: [...LIVE_APP_INSTALL_STATUSES] } },
    select: { id: true },
  });

  return install !== null;
});

const tolerateEnqueue = (cause: AddJobError | GetQueueError) =>
  Effect.logWarning("Failed to schedule an app structure event", { cause });

export const scheduleAppMessageFiled = Effect.fn("appEvents.scheduleMessageFiled")(function* ({
  key,
  payload,
}: KeyedAppEvent<AppMessageFiledPayload>) {
  const db = yield* PrismaService;
  const scheduling = yield* Effect.serviceOption(CircleChatScheduling);

  const changes = Array.filter(
    payload.changes,
    ({ fromPostId, toPostId }) => fromPostId !== toPostId,
  );

  if (Option.isNone(scheduling) || !Array.isNonEmptyReadonlyArray(changes)) return;

  const circle = yield* db.team.findUnique({
    where: { id: payload.teamId },
    select: { orgId: true },
  });

  if (circle === null || !(yield* workspaceHasLiveApp(circle.orgId))) return;

  yield* scheduling.value
    .appMessageFiled({ key, payload: { ...payload, changes } })
    .pipe(Effect.catchTags({ AddJobError: tolerateEnqueue, GetQueueError: tolerateEnqueue }));
});

const sameAgreement = Option.getEquivalence<AppConversationAgreement>(
  (left, right) => left.statement === right.statement && left.messageId === right.messageId,
);

interface CardChange {
  readonly previous: AppConversationSnapshot;
  readonly current: AppConversationSnapshot;
}

const pairCards = (
  before: ReadonlyArray<AppConversationSnapshot>,
  after: ReadonlyArray<AppConversationSnapshot>,
) =>
  Array.filterMap(before, (previous) =>
    Option.map(
      Array.findFirst(after, ({ postId }) => postId === previous.postId),
      (current): CardChange => ({ previous, current }),
    ),
  );

const conversationUpdate = ({ previous, current }: CardChange) => {
  const baseline = appConversationBaseline(previous);

  return Option.liftPredicate({ teamId: current.teamId, postId: current.postId, baseline }, () =>
    Array.isNonEmptyReadonlyArray(changedConversationFields(baseline, current)),
  );
};

const newAgreement = ({ previous, current }: CardChange) =>
  Option.map(
    Option.filter(current.agreement, () => !sameAgreement(previous.agreement, current.agreement)),
    ({ statement, sourceMessageIds }) => ({
      key: `${current.postId}-${current.revision}`,
      payload: {
        teamId: current.teamId,
        postId: current.postId,
        statement,
        sourceMessageIds,
        source: "machine" as const,
        revision: current.revision,
      },
    }),
  );

export const withAppCardEvents =
  ({ teamId, organizationId, postIds }: AppCardEventsOptions) =>
  <A, E, R>(write: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const scheduling = yield* Effect.serviceOption(CircleChatScheduling);

      if (Option.isNone(scheduling) || !Array.isNonEmptyReadonlyArray(postIds)) {
        return yield* write;
      }
      if (!(yield* workspaceHasLiveApp(organizationId))) return yield* write;

      const before = yield* loadAppConversationSnapshots(postIds);
      const result = yield* write;
      const after = yield* loadAppConversationSnapshots(postIds);
      const changes = Array.filter(
        pairCards(before, after),
        ({ current }) => current.teamId === teamId,
      );

      yield* Effect.all(
        [
          Effect.forEach(
            Array.filterMap(changes, conversationUpdate),
            scheduling.value.appConversationUpdated,
            { discard: true },
          ),
          Effect.forEach(
            Array.filterMap(changes, newAgreement),
            scheduling.value.appConversationAgreed,
            { discard: true },
          ),
        ],
        { discard: true },
      ).pipe(Effect.catchTags({ AddJobError: tolerateEnqueue, GetQueueError: tolerateEnqueue }));

      return result;
    });
