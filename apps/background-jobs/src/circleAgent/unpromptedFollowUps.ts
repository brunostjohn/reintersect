import type { JSONContent } from "@tiptap/core";
import type { UnpromptedClaimedTurn } from "./unpromptedState";
import type { CircleAgentUnpromptedTurnPayload, UnpromptedOrigin } from "./unpromptedTypes";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { getMentionedPersonIds, hasNode } from "@reintersect/tiptap/isomorphic";
import { Clock, Effect, Match, Option } from "effect";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { attachAgentBlocks } from "./integrationBlocks";
import { CircleAgentScheduling } from "./scheduling";
import { captureProactivePosted } from "./unpromptedAnalytics";

export interface UnpromptedFollowUpsOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly postId: Option.Option<string>;
  readonly messageId: string;
  readonly content: JSONContent;
}

export const scheduleUnpromptedFollowUps = Effect.fn("circleAgent.unprompted.followUps")(
  function* ({ organizationId, teamId, postId, messageId, content }: UnpromptedFollowUpsOptions) {
    const scheduling = yield* CircleAgentScheduling;

    const notScheduled = (cause: unknown) =>
      Effect.logError("Couldn't schedule follow-ups for an unprompted Reintersect post", {
        cause,
        messageId,
      });

    yield* attachAgentBlocks({ content, organizationId, teamId, postId, messageId }).pipe(
      logAndIgnoreFailure({
        label: "Couldn't attach agent blocks to an unprompted post",
        context: { messageId },
      }),
    );
    yield* scheduling
      .scheduleReplyFollowUps({
        commentId: messageId,
        repliesToId: null,
        mentionedMemberIds: getMentionedPersonIds(content),
      })
      .pipe(Effect.catchTags({ AddJobError: notScheduled, GetQueueError: notScheduled }));
    yield* Effect.transposeMapOption(
      Option.filter(postId, () => hasNode(content, "referenceBlock")),
      (filed) => scheduling.scheduleBindPostResources({ postId: filed }),
    ).pipe(Effect.catchTags({ AddJobError: notScheduled, GetQueueError: notScheduled }));
  },
);

export interface ProactivePostFollowUpsOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly origin: Extract<UnpromptedOrigin, { readonly _tag: "Proactive" }>;
  readonly postId: string;
  readonly content: JSONContent;
}

export const followUpProactivePost = Effect.fn("circleAgent.unprompted.followUpProactive")(
  function* ({ turn, payload, origin, postId, content }: ProactivePostFollowUpsOptions) {
    yield* scheduleUnpromptedFollowUps({
      organizationId: payload.organizationId,
      teamId: payload.circleId,
      postId: Option.some(postId),
      messageId: turn.messageId,
      content,
    });
    yield* captureProactivePosted({
      organizationId: payload.organizationId,
      teamId: payload.circleId,
      proactiveId: turn.proactiveId,
      postId,
      kind: origin.scene,
      lane: origin.lane,
      mentionCount: getMentionedPersonIds(content).length,
      turnId: turn.id,
    });
  },
);

const scheduleStructuring = Effect.fn("circleAgent.unprompted.structuring")(function* (
  teamId: string,
) {
  const structuring = yield* StructuringScheduling;

  const nowMs = yield* Clock.currentTimeMillis;
  const window = {
    teamId,
    activity: { id: createUlid(nowMs), occurredAt: nowMs },
    restartKey: Option.none<string>(),
  };
  const notScheduled = (cause: unknown) =>
    Effect.logWarning(
      "Couldn't advance structuring for an unprompted message; the sweep restarts it",
      {
        cause,
        teamId,
      },
    );

  yield* Effect.all(
    [
      structuring.advancePlace(window),
      structuring.advanceBatch(window),
      structuring.advanceSmalltalk(window),
    ],
    { discard: true },
  ).pipe(
    Effect.catchTags({
      AddJobError: notScheduled,
      GetQueueError: notScheduled,
      RedisError: notScheduled,
    }),
  );
});

const markRoutinePosted = Effect.fn("circleAgent.unprompted.routinePosted")(function* (
  origin: UnpromptedOrigin,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  yield* Match.value(origin).pipe(
    Match.tag("Routine", ({ routineId }) =>
      db.circleAgentRoutine
        .update({ where: { id: routineId }, data: { lastPostedAt: new Date(now) } })
        .pipe(Effect.asVoid),
    ),
    Match.orElse(() => Effect.void),
  );
});

export interface ChatMessageFollowUpsOptions {
  readonly turn: UnpromptedClaimedTurn;
  readonly payload: CircleAgentUnpromptedTurnPayload;
  readonly teamId: string;
  readonly content: JSONContent;
}

export const followUpChatMessage = Effect.fn("circleAgent.unprompted.followUpMessage")(function* ({
  turn,
  payload,
  teamId,
  content,
}: ChatMessageFollowUpsOptions) {
  yield* scheduleStructuring(teamId);
  yield* scheduleUnpromptedFollowUps({
    organizationId: payload.organizationId,
    teamId,
    postId: Option.none(),
    messageId: turn.messageId,
    content,
  });
  yield* markRoutinePosted(payload.origin).pipe(
    logAndIgnoreFailure({
      label: "Couldn't record when a routine last posted",
      context: { turnId: turn.id },
    }),
  );
});
