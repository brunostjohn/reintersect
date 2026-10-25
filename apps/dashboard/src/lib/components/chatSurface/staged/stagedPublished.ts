import type { StagedHeld } from "./stagedHeld.svelte";
import type { StagedPublishedMark, StagedStoreShape } from "./types";
import { Array, Clock, Duration, Effect, Option, Order, pipe, Schema } from "effect";

export const STAGED_PUBLISHED_MEMORY = Duration.minutes(10);

const PUBLISHED_LIMIT = 50;

const StagedPublishedMarksSchema: Schema.Schema<ReadonlyArray<StagedPublishedMark>> = Schema.Array(
  Schema.Struct({ messageId: Schema.String, publishedAt: Schema.Number }),
);

const byNewest = Order.reverse(
  Order.mapInput(Order.number, ({ publishedAt }: StagedPublishedMark) => publishedAt),
);

export interface SeedPublishedOptions {
  readonly held: StagedHeld;
  readonly store: StagedStoreShape;
}

export const publishedMarksOf = (stored: unknown) =>
  Option.getOrElse(Schema.decodeUnknownOption(StagedPublishedMarksSchema)(stored), () =>
    Array.empty<StagedPublishedMark>(),
  );

export const rememberPublished = (
  marks: ReadonlyArray<StagedPublishedMark>,
  mark: StagedPublishedMark,
) =>
  pipe(
    marks,
    Array.filter(
      ({ messageId, publishedAt }) =>
        messageId !== mark.messageId &&
        publishedAt >= mark.publishedAt - Duration.toMillis(STAGED_PUBLISHED_MEMORY),
    ),
    Array.append(mark),
    Array.sort(byNewest),
    Array.take(PUBLISHED_LIMIT),
  );

export const publishedSince = (marks: ReadonlyArray<StagedPublishedMark>, since: number) =>
  pipe(
    marks,
    Array.filter(({ publishedAt }) => publishedAt >= since),
    Array.map(({ messageId }) => messageId),
  );

export const seedPublished = Effect.fn("stagedPublished.seed")(function* ({
  held,
  store,
}: SeedPublishedOptions) {
  const now = yield* Clock.currentTimeMillis;

  const published = yield* store
    .published(now - Duration.toMillis(STAGED_PUBLISHED_MEMORY))
    .pipe(Effect.catchTag("StagedStoreUnavailable", () => Effect.succeed(Array.empty<string>())));

  yield* Effect.sync(() => held.notePublished(published));
});
