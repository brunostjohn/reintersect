import { StoryPassageAnchorSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Duration, Match, Option, Order, pipe, Schema } from "effect";

export const STORY_RUN_BAR_WINDOW = Duration.minutes(15);

export interface StoryRunBarRun {
  readonly id: string;
  readonly kind: string;
  readonly state: string;
  readonly anchor: unknown;
  readonly settledAt: number | null;
  readonly undoRequestedAt: number | null;
  readonly retryOfRunId: string | null;
  readonly segmentBlockIds: ReadonlyArray<string>;
  readonly createdAt: number;
  readonly finishedAt: number | null;
}

export type StoryRunBarKind = "actions" | "conflict" | "failed" | "refused";

export interface StoryRunBarView {
  readonly kind: StoryRunBarKind;
  readonly runId: string;
  readonly blockId: string;
  readonly segmentBlockIds: ReadonlyArray<string>;
  readonly expiresAt: number;
}

interface StoryRunBarPlace {
  readonly kind: StoryRunBarKind;
  readonly segmentBlockIds: ReadonlyArray<string>;
}

interface StoryRunBarViewsOptions {
  readonly runs: ReadonlyArray<StoryRunBarRun>;
  readonly now: number;
}

interface StoryRunBarViewOptions extends StoryRunBarViewsOptions {
  readonly run: StoryRunBarRun;
}

interface StoryRunsLeftOptions {
  readonly views: ReadonlyArray<StoryRunBarView>;
  readonly caretBlockIds: ReadonlyArray<string>;
}

const decodeAnchor = Schema.decodeUnknownOption(StoryPassageAnchorSchema);

export const storyRunBarExpiresAt = ({ finishedAt, createdAt }: StoryRunBarRun) =>
  (finishedAt ?? createdAt) + Duration.toMillis(STORY_RUN_BAR_WINDOW);

const steeredBlockIds = ({ kind, anchor }: StoryRunBarRun) =>
  pipe(
    decodeAnchor(anchor),
    Option.filter(() => kind === "steer"),
    Option.map(({ blockId }) => [blockId]),
  );

const appliedOriginal = ({ run, runs }: StoryRunBarViewOptions) =>
  pipe(
    Option.fromNullable(run.retryOfRunId),
    Option.flatMap((originalId) => Array.findFirst(runs, ({ id }) => id === originalId)),
    Option.filter(({ state }) => state === "applied"),
  );

const endedPlace = (options: StoryRunBarViewOptions) =>
  Option.match(appliedOriginal(options), {
    onNone: () =>
      Option.map(
        steeredBlockIds(options.run),
        (segmentBlockIds): StoryRunBarPlace => ({ kind: "failed", segmentBlockIds }),
      ),
    onSome: ({ segmentBlockIds }) =>
      Option.some<StoryRunBarPlace>({ kind: "refused", segmentBlockIds }),
  });

const barPlace = (options: StoryRunBarViewOptions) =>
  Match.value(options.run.state).pipe(
    Match.when("applied", () =>
      options.run.undoRequestedAt == null
        ? Option.some<StoryRunBarPlace>({
            kind: "actions",
            segmentBlockIds: options.run.segmentBlockIds,
          })
        : Option.none(),
    ),
    Match.when("undoConflict", () =>
      Option.some<StoryRunBarPlace>({
        kind: "conflict",
        segmentBlockIds: options.run.segmentBlockIds,
      }),
    ),
    Match.whenOr("failed", "empty", () => endedPlace(options)),
    Match.orElse(() => Option.none<StoryRunBarPlace>()),
  );

export const storyRunBarView = ({ run, runs, now }: StoryRunBarViewOptions) =>
  pipe(
    barPlace({ run, runs, now }),
    Option.filter(() => run.settledAt == null),
    Option.filter(() => now < storyRunBarExpiresAt(run)),
    Option.filter(() => !Array.some(runs, ({ retryOfRunId }) => retryOfRunId === run.id)),
    Option.flatMap(({ kind, segmentBlockIds }) =>
      Option.map(
        Array.head(segmentBlockIds),
        (blockId): StoryRunBarView => ({
          kind,
          runId: run.id,
          blockId,
          segmentBlockIds,
          expiresAt: storyRunBarExpiresAt(run),
        }),
      ),
    ),
  );

export const storyRunBarViews = ({ runs, now }: StoryRunBarViewsOptions) =>
  Array.filterMap(runs, (run) => storyRunBarView({ run, runs, now }));

export const storyRunBarNextExpiry = (views: ReadonlyArray<StoryRunBarView>) =>
  Array.match(views, {
    onEmpty: () => Option.none<number>(),
    onNonEmpty: (nonEmpty) =>
      Option.some(
        Array.min(
          Array.map(nonEmpty, ({ expiresAt }) => expiresAt),
          Order.number,
        ),
      ),
  });

export const storyRunCaretInside = (
  view: Pick<StoryRunBarView, "segmentBlockIds">,
  caretBlockIds: ReadonlyArray<string>,
) => Array.some(caretBlockIds, (blockId) => Array.contains(view.segmentBlockIds, blockId));

export const storyRunsLeftBehind = ({ views, caretBlockIds }: StoryRunsLeftOptions) =>
  Array.filterMap(views, (view) =>
    storyRunCaretInside(view, caretBlockIds) ? Option.none() : Option.some(view.runId),
  );
