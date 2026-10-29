import type { ComposingStory, ThreadCandidate } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, HashMap, Option, Record } from "effect";
import { applyCascade } from "#stories/assign/apply";
import { loadCascadeUnits } from "#stories/assign/units";
import { StoryCollabClient } from "#stories/collab/client";
import { StoryScheduling } from "#stories/scheduling";

const THREAD_TITLE_WRITE_PREFIX = "thread-title:";

export interface AttachThreadOptions {
  readonly story: ComposingStory;
  readonly units: ReadonlyArray<ThreadCandidate>;
}

export const attachThread = Effect.fn("stories.thread.attach")(function* ({
  story,
  units,
}: AttachThreadOptions) {
  const scores = HashMap.fromIterable(
    Array.map(units, ({ sourceKey, cosine }) => [sourceKey, cosine] as const),
  );
  const rooms = Record.toEntries(Array.groupBy(units, ({ roomKey }) => roomKey));

  const loaded = yield* Effect.forEach(rooms, ([roomKey, rows]) =>
    loadCascadeUnits({
      organizationId: story.organizationId,
      roomKey,
      unitKeys: Array.map(rows, ({ sourceKey }) => sourceKey),
    }),
  );
  const cascadeUnits = Array.flatten(loaded);
  const applied = yield* applyCascade({
    organizationId: story.organizationId,
    assignments: Array.map(cascadeUnits, (unit) => ({
      unit,
      storyId: story.id,
      rule: "requested" as const,
      score: Option.getOrElse(HashMap.get(scores, unit.unitKey), () => 0),
    })),
    refreshed: [],
    gone: [],
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": story.id,
    "stories.thread.attached": applied.inserted + applied.revived,
    "stories.thread.decisions": applied.decisions.inserted,
  });

  return applied.inserted + applied.revived + applied.decisions.inserted;
});

export interface RetitleThreadOptions {
  readonly story: ComposingStory;
  readonly title: string;
  readonly emoji: string;
}

export const retitleThread = Effect.fn("stories.thread.retitle")(function* ({
  story,
  title,
  emoji,
}: RetitleThreadOptions) {
  const db = yield* PrismaService;
  const collab = yield* StoryCollabClient;

  const nowMs = yield* Clock.currentTimeMillis;

  yield* db.story.update({
    where: { id: story.id },
    data: { title, emoji, titleSource: "machine" },
  });

  const logSkipped = ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't retitle a found story's document; kept the row title", {
      storyId: story.id,
      error: _tag,
    });

  yield* collab
    .write({
      storyId: story.id,
      request: {
        origin: {
          kind: "agent",
          writeId: `${THREAD_TITLE_WRITE_PREFIX}${story.id}:${nowMs}`,
          passGate: null,
          revisionId: null,
          steerId: null,
          requestedByMemberId: null,
        },
        ops: [{ _tag: "setTitle", emoji, title }],
        durability: "applied",
      },
    })
    .pipe(
      Effect.catchTags({
        StoryCollabNotConfiguredError: logSkipped,
        StoryCollabNotFoundError: logSkipped,
        StoryCollabUnavailableError: logSkipped,
        StoryCollabRejectedError: logSkipped,
        StoryCollabDecodeError: logSkipped,
      }),
    );
});

export const requestThreadWrite = Effect.fn("stories.thread.requestWrite")(function* (
  story: ComposingStory,
) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const { count } = yield* db.story.updateMany({
    where: { id: story.id, composeState: "finding" },
    data: { composeState: "writing" },
  });

  if (count === 0) return false;

  yield* scheduling.requestStoryWrite({ storyId: story.id, reason: "manual" });

  return true;
});
