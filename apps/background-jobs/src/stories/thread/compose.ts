import type { StoryComposeState } from "@reintersect/effect/schema";
import type { ComposingStory } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Match, Option, pipe } from "effect";
import { Notifications } from "#exports/services/notifications";
import {
  STORY_THREAD_EMPTY_NOTIFICATION,
  STORY_THREAD_FAILED_NOTIFICATION,
  STORY_THREAD_READY_NOTIFICATION,
} from "#notifications/storyThread";
import { storyStanding } from "#stories/assign/rows";
import { storyHasLiveViewer } from "./presence.ts";
import { ComposeOutcome } from "./types.ts";

export type StoryThreadNotice = "ready" | "empty" | "failed";

export interface LoadedComposingStory {
  readonly story: ComposingStory;
  readonly state: StoryComposeState;
}

export const loadComposingStory = Effect.fn("stories.thread.loadComposing")(function* (
  storyId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.story.findUnique({
    where: { id: storyId },
    select: {
      id: true,
      organizationId: true,
      composeState: true,
      composePrompt: true,
      composeRequestedByMemberId: true,
      dismissedAt: true,
      mergedIntoStoryId: true,
      archivedAt: true,
    },
  });

  return pipe(
    Option.fromNullable(row),
    Option.filter((story) => storyStanding(story) === "live"),
    Option.flatMap(
      ({ id, organizationId, composeState, composePrompt, composeRequestedByMemberId }) =>
        Option.all({
          state: Option.fromNullable(composeState),
          prompt: Option.fromNullable(composePrompt),
          requesterId: Option.fromNullable(composeRequestedByMemberId),
        }).pipe(
          Option.map(
            ({ state, prompt, requesterId }): LoadedComposingStory => ({
              story: { id, organizationId, prompt, requesterId },
              state,
            }),
          ),
        ),
    ),
  );
});

export interface NotifyRequesterOptions {
  readonly story: Pick<ComposingStory, "id" | "requesterId">;
  readonly notice: StoryThreadNotice;
  readonly present: boolean;
}

export const notifyRequester = Effect.fn("stories.thread.notifyRequester")(
  function* ({ story, notice, present }: NotifyRequesterOptions) {
    const notify = yield* Notifications;

    yield* Effect.annotateCurrentSpan({
      "story.id": story.id,
      "stories.thread.notice": notice,
      "stories.thread.requester_present": present,
    });

    if (present) return;

    const nowMs = yield* Clock.currentTimeMillis;
    const options = {
      payload: { storyId: story.id, memberId: story.requesterId, notifiedAt: nowMs },
      idempotencyKey: `${story.id}-${nowMs}`,
    };

    yield* Match.value(notice).pipe(
      Match.when("ready", () => notify(STORY_THREAD_READY_NOTIFICATION, options)),
      Match.when("empty", () => notify(STORY_THREAD_EMPTY_NOTIFICATION, options)),
      Match.when("failed", () => notify(STORY_THREAD_FAILED_NOTIFICATION, options)),
      Match.exhaustive,
    );
  },
  Effect.catchTag("AddNotificationError", () =>
    Effect.logWarning("Couldn't notify the requester of a story thread"),
  ),
);

export interface SettleComposeOutcomeOptions {
  readonly story: ComposingStory;
  readonly from: StoryComposeState;
  readonly outcome: ComposeOutcome;
}

export const settleComposeOutcome = Effect.fn("stories.thread.settleOutcome")(function* ({
  story,
  from,
  outcome,
}: SettleComposeOutcomeOptions) {
  const db = yield* PrismaService;

  const data = ComposeOutcome.$match(outcome, {
    Empty: () => ({ composeState: "empty" as const, composeFailure: "no_match" }),
    Failed: ({ failure }) => ({ composeState: "failed" as const, composeFailure: failure }),
  });
  const present = yield* storyHasLiveViewer(story.id);
  const { count } = yield* db.story.updateMany({
    where: { id: story.id, composeState: from },
    data,
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": story.id,
    "stories.thread.outcome": data.composeState,
    "stories.thread.failure": data.composeFailure,
  });

  if (count === 0) return false;

  yield* notifyRequester({
    story,
    notice: ComposeOutcome.$is("Empty")(outcome) ? "empty" : "failed",
    present,
  });

  return true;
});
