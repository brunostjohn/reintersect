import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, Clock, Effect, Match, Number, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { gateColumns, readableStoryRow } from "#helpers/index";
import {
  assertNotComposing,
  assertPassesGate,
  findReadableStory,
  refuseComposing,
  STORY_UNAVAILABLE_MESSAGE,
  unavailable,
} from "#mutations/stories/access";
import {
  STORY_GUIDANCE_MAX_CHARS,
  STORY_GUIDANCE_MAX_LINES,
  StoryAddGuidanceArgsSchema,
  StoryEditGuidanceArgsSchema,
} from "#mutations/stories/schemas";

export const STORY_GUIDANCE_PERSON_RETIRED_REASON = "removed_by_person";

export const STORY_GUIDANCE_FULL_MESSAGE = "There's no room for more guidance here.";

interface GuidanceRoomOptions {
  readonly storyId: string;
  readonly gateKey: string;
  readonly addedLines: number;
  readonly addedChars: number;
}

const assertGuidanceRoom = Effect.fn("stories.assertGuidanceRoom.client")(function* ({
  storyId,
  gateKey,
  addedLines,
  addedChars,
}: GuidanceRoomOptions) {
  const tx = yield* TransactionService;

  const lines = yield* tx.run(
    builder.storyGuidance
      .where("storyId", "=", storyId)
      .where("gateKey", "=", gateKey)
      .where("status", "=", "active"),
  );
  const chars = Number.sumAll(Array.map(lines, ({ text }) => text.length));

  if (
    lines.length + addedLines > STORY_GUIDANCE_MAX_LINES ||
    chars + addedChars > STORY_GUIDANCE_MAX_CHARS
  )
    return yield* new InvalidArgumentException({
      message: STORY_GUIDANCE_FULL_MESSAGE,
      argumentName: "text",
    });
});

export const storyGuidanceClientMutators = {
  addGuidance: defineEffectMutator(
    StoryAddGuidanceArgsSchema,
    Effect.fn("stories.addGuidance.client")(function* ({
      args: { id, storyId, gate, kind, text, createdAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const story = yield* findReadableStory({ ctx, storyId });

      if (story.mergedIntoStoryId != null)
        return yield* new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE });

      yield* refuseComposing(story);

      const gated = gateColumns(gate);

      yield* assertPassesGate({ ctx, gate });
      yield* assertGuidanceRoom({
        storyId,
        gateKey: gated.gateKey,
        addedLines: 1,
        addedChars: text.length,
      });
      yield* tx.mutate.storyGuidance.insert({
        ...gated,
        id,
        storyId,
        organizationId: story.organizationId,
        kind,
        text,
        authorKind: "person",
        authorMemberId: ctx.memberId,
        steerIds: [],
        status: "active",
        createdAt,
        updatedAt: createdAt,
      });
    }),
  ),
  editGuidance: defineEffectMutator(
    StoryEditGuidanceArgsSchema,
    Effect.fn("stories.editGuidance.client")(function* ({ args: { guidanceId, change }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const guidance = yield* tx
        .run(
          builder.storyGuidance
            .where("id", "=", guidanceId)
            .where("status", "=", "active")
            .where(readableStoryRow(ctx))
            .one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.catchTag(
            "NoSuchElementException",
            unavailable("That guidance line isn't available."),
          ),
        );
      const authorship =
        guidance.authorKind === "agent"
          ? { authorKind: "person" as const, authorMemberId: ctx.memberId }
          : {};
      const columns = Match.value(change).pipe(
        Match.tag("edit", ({ text }) => ({ text, ...authorship })),
        Match.tag("retire", () => ({
          status: "retired" as const,
          retiredReason: STORY_GUIDANCE_PERSON_RETIRED_REASON,
        })),
        Match.exhaustive,
      );
      const addedChars = Match.value(change).pipe(
        Match.tag("edit", ({ text }) => text.length - guidance.text.length),
        Match.tag("retire", () => -guidance.text.length),
        Match.exhaustive,
      );
      const changed = change._tag === "retire" || change.text !== guidance.text;

      yield* assertNotComposing(guidance.storyId);
      yield* assertGuidanceRoom({
        storyId: guidance.storyId,
        gateKey: guidance.gateKey,
        addedLines: 0,
        addedChars,
      }).pipe(Effect.when(() => addedChars > 0));
      yield* tx.mutate.storyGuidance
        .update({
          id: guidanceId,
          ...columns,
          editedAt: now,
          editedByMemberId: ctx.memberId,
          updatedAt: now,
        })
        .pipe(Effect.when(() => changed));

      return { changed };
    }),
  ),
};
