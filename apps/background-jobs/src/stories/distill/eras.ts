import type { StoryOp } from "#stories/write/contract";
import type { StoryBlockView, StoryPassContext } from "#stories/write/types";
import type { StoryHistoryEras } from "./schema.ts";
import type { DeadCites, HistoryEntry, HistoryEra } from "./types.ts";
import {
  Array,
  DateTime,
  Duration,
  HashSet,
  Match,
  Number,
  Option,
  Order,
  pipe,
  Record,
} from "effect";
import { STORY_FOLD_MIN_ENTRIES, STORY_UPDATE_MAX_OPS } from "#stories/write/contract";
import {
  blockHistoryPeriod,
  coveringPeriodLabel,
  historyPeriodEnd,
  historyPeriodLabel,
  STORY_HISTORY_LEVEL_RANK,
  STORY_HISTORY_LEVELS,
} from "#stories/write/historyLead";
import { passWrites } from "#stories/write/scope";
import { STORY_HISTORY_MAX_ENTRIES } from "#stories/write/validate/budgets";
import { STORY_MONTH_ERA_AGE, STORY_QUARTER_ERA_AGE } from "./contract.ts";

const MAX_COARSENING = 2;

const COARSENINGS = [0, 1, MAX_COARSENING];

const MONTH_AGE_MS = Duration.toMillis(STORY_MONTH_ERA_AGE);

const QUARTER_AGE_MS = Duration.toMillis(STORY_QUARTER_ERA_AGE);

export const STORY_ERA_FOLD_WHY = "Older History folds into one entry per period.";

interface PlacedEntry {
  readonly entry: HistoryEntry;
  readonly slot: string;
}

type EraDraft = Omit<HistoryEra, "key">;

const foldable = (ctx: StoryPassContext) => (block: StoryBlockView) =>
  block.region === "history" &&
  block.owner === "writer" &&
  Option.isNone(block.lastHumanEditAt) &&
  !ctx.unsettledBlockIds.has(block.blockId) &&
  passWrites(ctx.pass, block.gate);

const historyEntries = (ctx: StoryPassContext) =>
  Array.filterMap(Array.filter(ctx.blocks, foldable(ctx)), (block) =>
    Option.map(
      blockHistoryPeriod(block),
      (period): HistoryEntry => ({
        blockId: block.blockId,
        gate: block.gate,
        at: historyPeriodEnd(period),
        period,
        text: Array.join(
          Array.map(block.sentences, ({ text }) => text),
          " ",
        ),
        cites: Array.dedupe(Array.flatMap(block.sentences, ({ cites }) => cites)),
      }),
    ),
  );

const ageRank = (ageMs: number) =>
  Match.value(ageMs).pipe(
    Match.when(
      (age) => age > QUARTER_AGE_MS,
      () => Option.some(STORY_HISTORY_LEVEL_RANK.quarter),
    ),
    Match.when(
      (age) => age > MONTH_AGE_MS,
      () => Option.some(STORY_HISTORY_LEVEL_RANK.month),
    ),
    Match.orElse(() => Option.none<number>()),
  );

const slotOf = ({ period }: HistoryEntry, rank: number) =>
  historyPeriodLabel({
    level:
      STORY_HISTORY_LEVELS[
        Math.min(
          STORY_HISTORY_LEVEL_RANK.year,
          Math.max(rank, STORY_HISTORY_LEVEL_RANK[period.level]),
        )
      ],
    start: period.start,
  });

interface GroupOptions {
  readonly entries: ReadonlyArray<HistoryEntry>;
  readonly now: DateTime.Utc;
  readonly coarsening: number;
}

const groupsAt = ({ entries, now, coarsening }: GroupOptions) =>
  pipe(
    Array.filterMap(entries, (entry) =>
      Option.map(
        ageRank(DateTime.distance(entry.at, now)),
        (rank): PlacedEntry => ({
          entry,
          slot: `${entry.gate ?? ""}|${slotOf(entry, rank + coarsening)}`,
        }),
      ),
    ),
    Array.groupBy(({ slot }) => slot),
    Record.values,
    Array.filter((group) => group.length >= STORY_FOLD_MIN_ENTRIES),
  );

const BY_FIRST_ENTRY = Order.mapInput(DateTime.Order, (era: EraDraft) => era.entries[0].at);

const BY_DATE = Order.mapInput(DateTime.Order, ({ at }: HistoryEntry) => at);

export interface HistoryErasOptions {
  readonly ctx: StoryPassContext;
  readonly dead: DeadCites;
}

export const historyEras = ({ ctx, dead }: HistoryErasOptions) => {
  const entries = historyEntries(ctx);
  const total = Array.filter(
    ctx.blocks,
    ({ region, gate }) => region === "history" && passWrites(ctx.pass, gate),
  ).length;
  const projected = (level: number) =>
    total -
    Number.sumAll(
      Array.map(
        groupsAt({ entries, now: ctx.now, coarsening: level }),
        (group) => group.length - 1,
      ),
    );
  const coarsening = Option.getOrElse(
    Array.findFirst(COARSENINGS, (level) => projected(level) <= STORY_HISTORY_MAX_ENTRIES),
    () => MAX_COARSENING,
  );

  return pipe(
    groupsAt({ entries, now: ctx.now, coarsening }),
    Array.map((group): EraDraft => {
      const members = Array.sort(
        Array.map(group, ({ entry }) => entry),
        BY_DATE,
      );

      return {
        label: coveringPeriodLabel(Array.map(members, ({ period }) => period)),
        entries: members,
        cites: Array.filter(
          Array.dedupe(Array.flatMap(members, ({ cites }) => cites)),
          (key) => !HashSet.has(dead, key),
        ),
      };
    }),
    Array.filter(({ cites }) => Array.isNonEmptyReadonlyArray(cites)),
    Array.sort(BY_FIRST_ENTRY),
    Array.take(STORY_UPDATE_MAX_OPS),
    Array.map((era, index): HistoryEra => ({ ...era, key: `era${index + 1}` })),
  );
};

export const eraFoldOps = (eras: ReadonlyArray<HistoryEra>, answer: StoryHistoryEras) =>
  Array.filterMap(eras, (era) =>
    Option.map(
      Array.findFirst(answer.eras, (written) => written.era === era.key),
      ({ sentences }): StoryOp => ({
        kind: "FoldHistory",
        blockIds: Array.map(era.entries, ({ blockId }) => blockId),
        sentences,
        why: STORY_ERA_FOLD_WHY,
        overridesHuman: false,
        contradictingEvidence: [],
      }),
    ),
  );
