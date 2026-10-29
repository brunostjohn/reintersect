import type {
  LoadedStoryUnit,
  StoryUnitFeedCursor,
  StoryUnitPage,
  StoryUnitPageOptions,
} from "#stories/units/types";
import { Array, Effect, Option } from "effect";
import { loadSourceLabels } from "#stories/assign/labels";
import { agentChatUnitPage } from "#stories/units/agentChat";
import { callUnitPage } from "#stories/units/call";
import { codingSessionUnitPage } from "#stories/units/codingSession";
import { conversationUnitPage } from "#stories/units/conversation";
import { dmWindowUnitPage } from "#stories/units/dm";
import { StoryUnitEligibility } from "#stories/units/types";
import { upsertStoryUnits } from "#stories/units/upsert";

export const SNAPSHOT_PAGE_SIZE = 200;

const SNAPSHOT_READ_PAGE_SIZE = 1_000_000;

interface FeedState {
  readonly after: Option.Option<StoryUnitFeedCursor>;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly done: boolean;
}

interface SweepMode {
  readonly limit: number;
  readonly persist: boolean;
}

interface SweepFeedOptions<E, R> {
  readonly organizationId: string;
  readonly load: (options: StoryUnitPageOptions) => Effect.Effect<StoryUnitPage, E, R>;
  readonly mode: SweepMode;
}

const START: FeedState = { after: Option.none(), units: [], done: false };

const PERSISTED: SweepMode = { limit: SNAPSHOT_PAGE_SIZE, persist: true };

const READ_ONLY: SweepMode = { limit: SNAPSHOT_READ_PAGE_SIZE, persist: false };

const sweepFeed = <E, R>({ organizationId, load, mode }: SweepFeedOptions<E, R>) =>
  Effect.iterate(START, {
    while: ({ done }) => !done,
    body: (state) =>
      Effect.gen(function* () {
        const page = yield* load({ organizationId, after: state.after, limit: mode.limit });

        yield* Effect.when(
          upsertStoryUnits(Array.map(page.units, ({ draft }) => draft)),
          () => mode.persist,
        );

        return {
          after: page.cursor,
          units: [...state.units, ...page.units],
          done: page.done,
        } satisfies FeedState;
      }),
  });

const sweepUnits = (organizationId: string, mode: SweepMode) =>
  Effect.map(
    Effect.all([
      sweepFeed({ organizationId, load: conversationUnitPage, mode }),
      sweepFeed({ organizationId, load: callUnitPage, mode }),
      sweepFeed({ organizationId, load: dmWindowUnitPage, mode }),
      sweepFeed({ organizationId, load: agentChatUnitPage, mode }),
      sweepFeed({ organizationId, load: codingSessionUnitPage, mode }),
    ]),
    (feeds) =>
      Array.reverse(
        Array.dedupeWith(
          Array.reverse(Array.flatMap(feeds, ({ units }) => units)),
          (left, right) => left.draft.sourceKey === right.draft.sourceKey,
        ),
      ),
  );

export const snapshotUnits = Effect.fn("evals.stories.snapshot.units")(function* (
  organizationId: string,
) {
  return yield* sweepUnits(organizationId, PERSISTED);
});

export const readSnapshotUnits = Effect.fn("evals.stories.snapshot.readUnits")(function* (
  organizationId: string,
) {
  return yield* sweepUnits(organizationId, READ_ONLY);
});

export const isEligibleUnit = ({ draft }: LoadedStoryUnit) =>
  StoryUnitEligibility.$is("Eligible")(draft.eligibility);

export const snapshotLabels = (organizationId: string, units: ReadonlyArray<LoadedStoryUnit>) =>
  loadSourceLabels({
    organizationId,
    refs: Array.map(units, ({ draft }) => ({
      sourceKey: draft.sourceKey,
      kind: draft.kind,
      id: draft.sourceId,
    })),
  });
