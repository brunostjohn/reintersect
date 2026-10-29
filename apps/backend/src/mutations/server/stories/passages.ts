import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReadResult } from "@reintersect/story-doc";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type {
  ClaimedBlockGate,
  ClaimedPassageGate,
  ResolvedStoryPassage,
  StoryBlockLookup,
  StoryPassageLookup,
} from "#mutations/server/stories/types";
import { TransactionService } from "@reintersect/effect/clientServices";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { readableNarrowedStory } from "@reintersect/zero/helpers";
import { STORY_GATE_REFUSED_MESSAGE, STORY_UNAVAILABLE_MESSAGE } from "@reintersect/zero/mutations";
import { Context, Effect, Layer, Option, Schema } from "effect";

export class StoryPassagesUnavailableError extends Schema.TaggedError<StoryPassagesUnavailableError>()(
  "StoryPassagesUnavailableError",
  { storyId: Schema.String, message: Schema.String },
) {}

export class StoryPassages extends Context.Tag("@reintersect/backend/StoryPassages")<
  StoryPassages,
  {
    readonly blockGate: (
      lookup: StoryBlockLookup,
    ) => Effect.Effect<Option.Option<StoryGate | null>, StoryPassagesUnavailableError>;
    readonly passage: (
      lookup: StoryPassageLookup,
    ) => Effect.Effect<Option.Option<ResolvedStoryPassage>, StoryPassagesUnavailableError>;
    readonly ungatedStory: (
      storyId: string,
    ) => Effect.Effect<Option.Option<StoryReadResult>, StoryPassagesUnavailableError>;
  }
>() {}

const passagesUnavailable = ({ storyId }: Pick<StoryBlockLookup, "storyId">) =>
  Effect.fail(
    new StoryPassagesUnavailableError({ storyId, message: "Story passages are unavailable" }),
  );

export const StoryPassagesUnavailableLive = Layer.succeed(StoryPassages, {
  blockGate: passagesUnavailable,
  passage: passagesUnavailable,
  ungatedStory: (storyId) => passagesUnavailable({ storyId }),
});

const refuseGate = () =>
  Effect.fail(new NotAllowedException({ message: STORY_GATE_REFUSED_MESSAGE }));

const storyUnavailable = (error: StoryPassagesUnavailableError) =>
  Effect.logWarning("Couldn't resolve a story passage", { storyId: error.storyId }).pipe(
    Effect.zipRight(Effect.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE }))),
  );

const requireReadableStory = Effect.fn("stories.passages.requireReadableStory")(function* (
  ctx: SessionCtx,
  storyId: string,
) {
  const tx = yield* TransactionService;

  yield* tx.run(readableNarrowedStory(ctx)(builder.story.where("id", "=", storyId)).one()).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE })),
    ),
  );
});

export const requireBlockGate = Effect.fn("stories.passages.requireBlockGate")(function* ({
  ctx,
  storyId,
  blockId,
  gate,
}: ClaimedBlockGate) {
  const passages = yield* StoryPassages;

  yield* requireReadableStory(ctx, storyId);

  const resolved = yield* passages
    .blockGate({ storyId, blockId })
    .pipe(Effect.catchTag("StoryPassagesUnavailableError", storyUnavailable));

  yield* Option.match(
    Option.filter(resolved, (blockGate) => blockGate === gate),
    { onNone: refuseGate, onSome: () => Effect.void },
  );
});

export const requirePassage = Effect.fn("stories.passages.requirePassage")(function* ({
  ctx,
  storyId,
  anchor,
  gate,
}: ClaimedPassageGate) {
  const passages = yield* StoryPassages;

  yield* requireReadableStory(ctx, storyId);

  const resolved = yield* passages
    .passage({ storyId, anchor })
    .pipe(Effect.catchTag("StoryPassagesUnavailableError", storyUnavailable));

  return yield* Option.match(
    Option.filter(resolved, (passage) => passage.gate === gate),
    { onNone: refuseGate, onSome: (passage) => Effect.succeed(passage.anchor) },
  );
});
