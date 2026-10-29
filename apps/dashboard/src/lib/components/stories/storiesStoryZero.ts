import type { StoryPageRow } from "@reintersect/zero";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { StoryRows } from "$lib/components/ui/settings/parts/publicLinks/publicLinksStoryZero";
import { Array, Match, Option, Order, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { storyList } from "$lib/components/ui/settings/parts/publicLinks/publicLinksStoryZero";
import {
  STORY_GATE_CIRCLES,
  STORY_SOURCE_READS,
  storyBrief,
  storyOutsideRow,
  storyPerson,
} from "./storiesFixtures";

export type StoriesStoryBrief = "loading" | "error" | "none" | ReadonlyArray<unknown>;

export type StoriesStoryPeople = "ready" | "pending" | "error" | "missing";

interface StoriesStoryOptions {
  readonly rows: StoryRows<StoryPageRow>;
  readonly brief?: StoriesStoryBrief;
  readonly people?: () => StoriesStoryPeople;
}

const STORY_ORDER = Order.combineAll([
  Order.mapInput(Order.reverse(Order.number), (row: StoryPageRow) => row.phaseRank),
  Order.mapInput(Order.reverse(Order.number), (row: StoryPageRow) => row.lastActivityAt),
  Order.mapInput(Order.reverse(Order.string), (row: StoryPageRow) => row.id),
]);

const ListArgs = Schema.Struct({
  view: Schema.optional(Schema.Literal("live", "dismissed")),
  q: Schema.optional(Schema.String),
  phase: Schema.optional(Schema.String),
});

const ArgsRecord = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const TIMELINE_QUERIES = ["stories.timelineMoments", "stories.sources"];

const SOURCE_QUERIES = [
  "posts.reference",
  "citations.citedSource",
  "calls.reference",
  "ai.conversation",
];

const argOf = (args: unknown, field: string) =>
  Option.getOrElse(
    Option.flatMap(Schema.decodeUnknownOption(ArgsRecord)(args), (record) =>
      Option.liftPredicate(record[field], Schema.is(Schema.String)),
    ),
    () => "",
  );

const idsOf = (args: unknown, field: string) =>
  Option.getOrElse(
    Option.flatMap(Schema.decodeUnknownOption(ArgsRecord)(args), (record) =>
      Option.liftPredicate(record[field], Schema.is(Schema.Array(Schema.String))),
    ),
    (): ReadonlyArray<string> => [],
  );

const sourceIdOf = (args: unknown) =>
  Option.getOrElse(
    Array.findFirst(["postId", "ref", "callId", "id"], (field) => argOf(args, field) !== "").pipe(
      Option.map((field) => argOf(args, field)),
    ),
    () => "",
  );

const listed = (row: StoryPageRow, { view = "live", q, phase }: typeof ListArgs.Type) =>
  (view === "dismissed" ? row.dismissedAt !== null : row.dismissedAt === null) &&
  (phase === undefined || row.phase === phase) &&
  (q === undefined || row.title.toLowerCase().includes(q.toLowerCase()));

const settledView = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const briefView = (brief: StoriesStoryBrief): StoryZeroView =>
  Match.value(brief).pipe(
    Match.when("loading", () => ({ current: undefined, details: UNKNOWN })),
    Match.when("error", () => ({ current: undefined, details: ERRORED })),
    Match.when("none", () => settledView(undefined)),
    Match.orElse((sentences) => settledView(storyBrief(sentences))),
  );

interface PersonViewOptions {
  readonly people: StoriesStoryPeople;
  readonly memberId: string;
}

const personView = ({ people, memberId }: PersonViewOptions): StoryZeroView =>
  Match.value(people).pipe(
    Match.when("pending", () => ({ current: undefined, details: UNKNOWN })),
    Match.when("error", () => ({ current: undefined, details: ERRORED })),
    Match.when("missing", () => settledView(undefined)),
    Match.when("ready", () => settledView(storyPerson(memberId))),
    Match.exhaustive,
  );

interface OutsideViewOptions {
  readonly people: StoriesStoryPeople;
  readonly personIds: ReadonlyArray<string>;
}

const outsideView = ({ people, personIds }: OutsideViewOptions): StoryZeroView =>
  Match.value(people).pipe(
    Match.when("pending", () => ({ current: [], details: UNKNOWN })),
    Match.when("error", () => ({ current: [], details: ERRORED })),
    Match.when("missing", () => settledView([])),
    Match.when("ready", () =>
      settledView(Array.filterMap(personIds, (id) => Option.fromNullable(storyOutsideRow(id)))),
    ),
    Match.exhaustive,
  );

const READY_PEOPLE = () => "ready" as const;

export const storiesStoryViews = ({
  rows,
  brief = "none",
  people = READY_PEOPLE,
}: StoriesStoryOptions) => {
  const lists = new Map<string, ReturnType<typeof storyList<StoryPageRow>>>();
  const views = new Map<string, StoryZeroView>();
  const known = rows === "loading" || rows === "error" ? [] : rows;

  const remember = (key: string, build: () => StoryZeroView) => {
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = build();
    views.set(key, view);

    return view;
  };

  const listFor = (args: unknown) => {
    const decoded = Schema.decodeUnknownSync(ListArgs)(args);
    const key = `${decoded.view ?? "live"}:${decoded.phase ?? ""}:${decoded.q ?? ""}`;
    const cached = lists.get(key);

    if (cached !== undefined) return cached;

    const matching =
      rows === "loading" || rows === "error" ? rows : rows.filter((row) => listed(row, decoded));
    const list = storyList({ rows: matching, newestFirst: STORY_ORDER });
    lists.set(key, list);

    return list;
  };

  const readOf = (queryName: string, args: unknown) => {
    if (queryName === "stories.reference") {
      const storyId = argOf(args, "storyId");

      return remember(`reference:${storyId}`, () =>
        settledView(known.find(({ id }) => id === storyId)),
      );
    }
    if (queryName === "people.person") {
      const memberId = argOf(args, "memberId");
      const state = people();

      return remember(`person:${memberId}:${state}`, () => personView({ people: state, memberId }));
    }
    if (queryName === "stories.waitingPeople") {
      const personIds = idsOf(args, "personIds");
      const state = people();

      return remember(`outside:${personIds.join(",")}:${state}`, () =>
        outsideView({ people: state, personIds }),
      );
    }
    if (queryName === "circles.byId") {
      const circleId = argOf(args, "circleId");

      return remember(`circle:${circleId}`, () => settledView(STORY_GATE_CIRCLES[circleId]));
    }
    if (TIMELINE_QUERIES.includes(queryName)) return remember(queryName, () => settledView([]));
    if (!SOURCE_QUERIES.includes(queryName)) return { current: undefined, details: UNKNOWN };

    const key = `${queryName}:${sourceIdOf(args)}`;

    return remember(key, () => settledView(STORY_SOURCE_READS[key]));
  };

  return (queryName: string | undefined, args: unknown): StoryZeroView => {
    if (queryName === "stories.page") return listFor(args).page(args);
    if (queryName === "stories.row") return listFor(args).single(args);
    if (queryName === "stories.brief") return remember("brief", () => briefView(brief));
    if (queryName === undefined) return { current: undefined, details: UNKNOWN };

    return readOf(queryName, args);
  };
};
