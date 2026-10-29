import type { StoryReadResult } from "@reintersect/story-doc";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Either, Option, Predicate, Schedule, Schema } from "effect";
import { invalidateStoryPublicLinks } from "#publicLinks/invalidation";
import { narrowStoredStory } from "#publicLinks/storyNarrow";
import { StoredStoryPayloadSchema } from "#publicLinks/storyPayload";
import { stopStoryPublicLinks } from "#publicLinks/storyStop";

export class StoryPublicLinksRefreshError extends Schema.TaggedError<StoryPublicLinksRefreshError>()(
  "StoryPublicLinksRefreshError",
  { storyId: Schema.String },
) {}

class StorySnapshotMovedError extends Schema.TaggedError<StorySnapshotMovedError>()(
  "StorySnapshotMovedError",
  { publicLinkId: Schema.String },
) {}

const StoredStoryPayloadJsonSchema = Schema.parseJson(StoredStoryPayloadSchema);

const SNAPSHOT_MOVED_RETRY = Schedule.exponential(Duration.millis(50)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

const failureTag = (error: unknown) =>
  Predicate.hasProperty(error, "_tag") && Predicate.isString(error._tag) ? error._tag : "unknown";

interface NarrowLinkOptions {
  readonly publicLinkId: string;
  readonly ungated: StoryReadResult;
}

const narrowLink = Effect.fn("publicLinks.story.narrowLink")(
  function* ({ publicLinkId, ungated }: NarrowLinkOptions) {
    const db = yield* PrismaService;

    const snapshot = yield* db.publicLinkSnapshot.findUnique({
      where: { publicLinkId },
      select: { token: true, payload: true },
    });
    const current = snapshot?.payload ?? null;

    if (snapshot === null || current === null) return false;

    const stored = yield* Schema.decodeUnknown(StoredStoryPayloadSchema)(current);
    const narrowed = narrowStoredStory(stored, ungated);

    if (Option.isNone(narrowed)) return false;

    const json = yield* Schema.encode(StoredStoryPayloadJsonSchema)(narrowed.value);
    const written = yield* db.publicLinkSnapshot.updateMany({
      where: { publicLinkId, token: snapshot.token, payload: { equals: current } },
      data: { payload: JSON.parse(json) },
    });

    if (written.count === 0) return yield* new StorySnapshotMovedError({ publicLinkId });

    return true;
  },
  Effect.retry({
    schedule: SNAPSHOT_MOVED_RETRY,
    while: Predicate.isTagged("StorySnapshotMovedError"),
  }),
);

export interface RefreshStoryPublicLinksOptions<E, R> {
  readonly organizationId: string;
  readonly storyId: string;
  readonly readUngated: Effect.Effect<StoryReadResult, E, R>;
}

export const refreshStoryPublicLinks = Effect.fn("publicLinks.story.refresh")(function* <E, R>({
  organizationId,
  storyId,
  readUngated,
}: RefreshStoryPublicLinksOptions<E, R>) {
  const db = yield* PrismaService;

  const refreshFailed = () => new StoryPublicLinksRefreshError({ storyId });
  const links = yield* db.publicLink
    .findMany({ where: { organizationId, storyId, kind: "story" }, select: { id: true } })
    .pipe(Effect.mapError(refreshFailed));

  if (!Array.isNonEmptyReadonlyArray(links)) return;

  const narrowed = yield* readUngated.pipe(
    Effect.flatMap((ungated) =>
      Effect.forEach(links, ({ id }) => narrowLink({ publicLinkId: id, ungated })),
    ),
    Effect.either,
  );

  if (Either.isLeft(narrowed)) {
    yield* Effect.logWarning("Couldn't narrow a shared story's public copy, so its link stops", {
      storyId,
      cause: failureTag(narrowed.left),
    });
    yield* stopStoryPublicLinks({ organizationId, storyId, reason: "refresh_failed" }).pipe(
      Effect.mapError(refreshFailed),
    );

    return;
  }

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "publicLinks.narrowed": Array.filter(narrowed.right, (changed) => changed).length,
  });
  yield* invalidateStoryPublicLinks({ storyIds: [storyId] });
});
