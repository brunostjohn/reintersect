import type { NotifySpeakersRelabeledOptions, VoiceSessionKind } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { snapshotChanges } from "./relabel.ts";
import { callRelabelPlan, loadCallVoices, memoRelabelPlan } from "./relabelLoad.ts";

export const STORY_RELABEL_MAX_CITATIONS = 200;

export const STORY_RELABEL_MAX_STORIES = 50;

export interface RelabelCitingStoriesOptions {
  readonly kind: VoiceSessionKind;
  readonly id: string;
}

export const notifySpeakersRelabeled = Effect.fn("stories.voice.notifyRelabeled")(function* ({
  organizationId,
  sourceRef,
  changes,
}: NotifySpeakersRelabeledOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  if (!Array.isNonEmptyReadonlyArray(changes)) return 0;

  const citations = yield* db.storyCitation.findMany({
    where: { organizationId, refKind: sourceRef.kind, refId: sourceRef.id },
    orderBy: [{ storyId: "asc" }, { blockId: "asc" }],
    select: { storyId: true },
    take: STORY_RELABEL_MAX_CITATIONS,
  });
  const citingIds = Array.take(
    Array.dedupe(Array.map(citations, ({ storyId }) => storyId)),
    STORY_RELABEL_MAX_STORIES,
  );
  const live = yield* db.story.findMany({
    where: {
      id: { in: citingIds },
      organizationId,
      mergedIntoStoryId: null,
      archivedAt: null,
      dismissedAt: null,
    },
    select: { id: true },
  });
  const refreshCause = { _tag: "speakersRelabeled" as const, sourceRef, changes };

  yield* Effect.forEach(
    live,
    ({ id }) => {
      const skipped = ({ _tag }: { readonly _tag: string }) =>
        Effect.logWarning("Couldn't ask a story to revise relabeled speakers", {
          storyId: id,
          error: _tag,
        });

      return scheduling
        .requestStoryWrite({ storyId: id, reason: "correction", refreshCause })
        .pipe(Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }));
    },
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({
    "stories.relabel.source_kind": sourceRef.kind,
    "stories.relabel.changes": changes.length,
    "stories.relabel.citing_stories": citingIds.length,
    "stories.relabel.requested": live.length,
  });

  return live.length;
});

export const relabelCitingStories = Effect.fn("stories.voice.relabelCitingStories")(function* ({
  kind,
  id,
}: RelabelCitingStoriesOptions) {
  const plan = yield* kind === "call" ? callRelabelPlan(id) : memoRelabelPlan(id);

  return yield* Option.match(plan, {
    onNone: () => Effect.succeed(0),
    onSome: notifySpeakersRelabeled,
  });
});

export const withCallSpeakerRelabels =
  (callId: string) =>
  <A, E, R>(refine: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const before = yield* loadCallVoices(callId);
      const refined = yield* refine;
      const after = yield* loadCallVoices(callId);

      yield* Option.match(Option.all({ before, after }), {
        onNone: () => Effect.succeed(0),
        onSome: (voices) =>
          notifySpeakersRelabeled({
            organizationId: voices.after.organizationId,
            sourceRef: { kind: "call", id: callId },
            changes: snapshotChanges(voices.before.voices, voices.after.voices),
          }),
      });

      return refined;
    }).pipe(Effect.withSpan("stories.voice.withCallSpeakerRelabels"));
