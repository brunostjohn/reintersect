import type { StoryCoverage } from "#stories/write/types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { STORY_UNGATED_KEY, type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import {
  Array,
  DateTime,
  Effect,
  HashMap,
  HashSet,
  Option,
  Order,
  pipe,
  Record,
  Schema,
} from "effect";
import { filterCovered } from "#stories/access/covers";
import { readersOfGates } from "#stories/access/readers";
import { audienceOf } from "#stories/assign/candidates";
import { storyCoverage } from "#stories/write/scope";
import { StoryPass } from "#stories/write/types";

export class StoryPassStoryNotFoundError extends Schema.TaggedError<StoryPassStoryNotFoundError>()(
  "StoryPassStoryNotFoundError",
  { storyId: Schema.String },
) {}

const STORY_PASS_SELECT = {
  id: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  titleSource: true,
  phase: true,
  phaseSource: true,
  phaseChangedAt: true,
  startedAt: true,
  lastActivityAt: true,
  createdAt: true,
  updatedAt: true,
  state: { select: { lastEditedAt: true } },
  doc: { select: { gates: { select: { gate: true } } } },
} satisfies Prisma.StorySelect;

export type StoryPassSourceRow = Pick<
  Prisma.StorySourceModel,
  "gateKey" | "state" | "lastActivityAt" | "createdAt" | "stateChangedAt"
>;

export interface StoryThroughRow {
  readonly gateKey: string;
  readonly throughAt: Date | null;
}

const StoryRowGateSchema = Schema.Union(Schema.Literal(STORY_UNGATED_KEY), StoryGateSchema);

export const storyRowGate = (gateKey: string) =>
  Option.map(Schema.decodeUnknownOption(StoryRowGateSchema)(gateKey), (gate) =>
    gate === STORY_UNGATED_KEY ? null : gate,
  );

export const latestThrough = (rows: ReadonlyArray<StoryThroughRow>) =>
  pipe(
    Array.filterMap(rows, ({ gateKey, throughAt }) =>
      Option.map(Option.fromNullable(throughAt), (at) => ({ gateKey, at })),
    ),
    Array.groupBy(({ gateKey }) => gateKey),
    Record.toEntries,
    Array.map(
      ([gateKey, group]): StoryThroughRow => ({
        gateKey,
        throughAt: Array.max(
          Array.map(group, ({ at }) => at),
          Order.Date,
        ),
      }),
    ),
  );

const throughAtOf = (revisions: ReadonlyArray<StoryThroughRow>, gateKey: string) =>
  pipe(
    Array.findFirst(revisions, (row) => row.gateKey === gateKey),
    Option.flatMap(({ throughAt }) => Option.fromNullable(throughAt)),
    Option.map(DateTime.unsafeFromDate),
  );

export const passThroughAt = (revisions: ReadonlyArray<StoryThroughRow>, pass: StoryPass) =>
  StoryPass.$match(pass, {
    Audience: () => throughAtOf(revisions, STORY_UNGATED_KEY),
    Gate: ({ gate }) => throughAtOf(revisions, gate),
    Readers: ({ gates }) =>
      Option.map(Option.all(Array.map(gates, (gate) => throughAtOf(revisions, gate))), (each) =>
        Array.min(each, DateTime.Order),
      ),
  });

const changedSince = (row: StoryPassSourceRow, at: DateTime.Utc) =>
  Array.some([row.lastActivityAt, row.createdAt, row.stateChangedAt], (changedAt) =>
    Option.exists(Option.fromNullable(changedAt), (each) =>
      DateTime.greaterThan(DateTime.unsafeFromDate(each), at),
    ),
  );

export interface PlanPassesOptions {
  readonly coverage: StoryCoverage;
  readonly sources: ReadonlyArray<StoryPassSourceRow>;
  readonly revisions: ReadonlyArray<StoryThroughRow>;
  readonly readerKeys: HashMap.HashMap<StoryGate, string>;
}

const gateDue = (gate: StoryGate, { sources, revisions }: PlanPassesOptions) => {
  const own = Array.filter(sources, ({ gateKey }) => gateKey === gate);

  return Option.match(passThroughAt(revisions, StoryPass.Gate({ gate })), {
    onNone: () => Array.some(own, ({ state }) => state === "active"),
    onSome: (at) => Array.some(own, (row) => changedSince(row, at)),
  });
};

const BY_LEAD_GATE = Order.mapInput(Order.string, (gates: Array.NonEmptyReadonlyArray<StoryGate>) =>
  Array.headNonEmpty(gates),
);

export const readerKeysOf = (readers: HashMap.HashMap<StoryGate, HashSet.HashSet<string>>) =>
  HashMap.map(readers, (memberIds) =>
    Array.join(Array.sort(HashSet.toValues(memberIds), Order.string), ","),
  );

export const readerSets = (
  gates: ReadonlyArray<StoryGate>,
  readerKeys: HashMap.HashMap<StoryGate, string>,
) =>
  pipe(
    gates,
    Array.dedupe,
    Array.sort(Order.string),
    Array.groupBy((gate) => Option.getOrElse(HashMap.get(readerKeys, gate), () => gate)),
    Record.values,
    Array.sort(BY_LEAD_GATE),
  );

export const planPasses = (options: PlanPassesOptions) => [
  StoryPass.Audience(),
  ...pipe(
    readerSets(
      Array.filter(
        Array.filterMap(options.sources, ({ gateKey }) =>
          Option.flatMap(storyRowGate(gateKey), Option.fromNullable),
        ),
        (gate) => !HashSet.has(options.coverage.gates, gate),
      ),
      options.readerKeys,
    ),
    Array.filter((gates) => Array.some(gates, (gate) => gateDue(gate, options))),
    Array.map((gates) => StoryPass.Readers({ gates })),
  ),
];

export interface StoryPassFactsOptions {
  readonly organizationId: string;
  readonly storyId: string;
}

export const loadStoryPassFacts = Effect.fn("stories.write.loadPassFacts")(function* ({
  organizationId,
  storyId,
}: StoryPassFactsOptions) {
  const db = yield* PrismaService;

  const story = yield* db.story
    .findFirst({ where: { id: storyId, organizationId }, select: STORY_PASS_SELECT })
    .pipe(
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new StoryPassStoryNotFoundError({ storyId })),
      ),
    );
  const audience = yield* Option.match(audienceOf(story), {
    onNone: () => Effect.dieMessage(`Story ${storyId} has an audience kind without its id`),
    onSome: Effect.succeed,
  });
  const sources = yield* db.storySource.findMany({ where: { storyId, organizationId } });
  const revisions = yield* db.storyRevision.findMany({
    where: { storyId, throughAt: { not: null } },
    orderBy: [{ throughAt: "desc" }, { id: "desc" }],
    distinct: ["gateKey"],
    select: { gateKey: true, throughAt: true },
  });
  const cursors = yield* db.storyPassCursor.findMany({
    where: { storyId },
    select: { gateKey: true, throughAt: true },
  });

  const candidateGates = pipe(
    [
      ...Array.map(sources, ({ gateKey }) => gateKey),
      ...Array.map(story.doc?.gates ?? [], ({ gate }) => gate),
    ],
    Array.filterMap((key) => Option.flatMap(storyRowGate(key), Option.fromNullable)),
    Array.dedupe,
  );
  const covered = yield* filterCovered({
    organizationId,
    audience,
    gates: [Option.none(), ...Array.map(candidateGates, (gate) => Option.some(gate))],
  });
  const coverage = storyCoverage({ audience, covered });
  const readers = yield* readersOfGates({
    organizationId,
    gates: Array.filter(candidateGates, (gate) => !HashSet.has(coverage.gates, gate)),
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.write.sources": sources.length,
    "stories.write.covered_gates": covered.length,
    "stories.write.private_gates": HashMap.size(readers),
  });

  return {
    story,
    audience,
    sources,
    revisions: latestThrough([...revisions, ...cursors]),
    candidateGates,
    coverage,
    readerKeys: readerKeysOf(readers),
  };
});

export const loadStoryPasses = (options: StoryPassFactsOptions) =>
  Effect.map(loadStoryPassFacts(options), planPasses);
