import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { LiveScenario } from "./storyLiveFixtures";
import type { LiveMemoScenario } from "./storyLiveMemoFixtures";
import { Array, Match, Option, Schema } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import {
  liveActivityRows,
  liveCircle,
  liveCitedDecision,
  liveParticipantIds,
  livePerson,
  liveRelatedCard,
  liveRunMessages,
  liveSettledRows,
  liveSources,
  liveStory,
} from "./storyLiveFixtures";
import { LIVE_MEMO_MESSAGE_ID, liveMemoMessage } from "./storyLiveMemoFixtures";
import {
  liveAgentConversation,
  liveAgentRunMessages,
  liveDmRunMessages,
  liveShapedRunMessages,
} from "./storyMessageRunFixtures";

export interface LiveStoryZeroOptions {
  readonly scenario: LiveScenario;
  readonly deletedMessageIds?: ReadonlyArray<string>;
  readonly memo?: LiveMemoScenario;
  readonly extra?: (queryName: string, args: unknown) => Option.Option<StoryZeroView>;
}

const runMessagesFor = (messageIds: ReadonlyArray<string>, memo: LiveMemoScenario) => [
  ...liveRunMessages(messageIds),
  ...liveShapedRunMessages(messageIds),
  ...(messageIds.includes(LIVE_MEMO_MESSAGE_ID) ? [liveMemoMessage(memo)] : []),
];

const ArgsRecord = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const decodeArgs = Schema.decodeUnknownOption(ArgsRecord);

const stringArg = (args: unknown, field: string) =>
  Option.getOrElse(
    Option.flatMap(decodeArgs(args), (record) =>
      Option.liftPredicate(record[field], Schema.is(Schema.String)),
    ),
    () => "",
  );

const numberArg = (args: unknown, field: string) =>
  Option.flatMap(decodeArgs(args), (record) =>
    Option.liftPredicate(record[field], Schema.is(Schema.Number)),
  );

const idsArg = (args: unknown, field: string) =>
  Option.getOrElse(
    Option.flatMap(decodeArgs(args), (record) =>
      Option.liftPredicate(record[field], Schema.is(Schema.Array(Schema.String))),
    ),
    () => [],
  );

const settled = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const scenarioRows = (scenario: LiveScenario, rows: (count: number) => ReadonlyArray<unknown>) =>
  Match.value(scenario).pipe(
    Match.when("loading", (): StoryZeroView => ({ current: [], details: UNKNOWN })),
    Match.when("error", (): StoryZeroView => ({ current: [], details: ERRORED })),
    Match.when("empty", () => settled([])),
    Match.when("populated", () => settled(rows(3))),
    Match.when("many", () => settled(rows(40))),
    Match.exhaustive,
  );

const runView = (scenario: LiveScenario, rows: () => ReadonlyArray<unknown>) =>
  Match.value(scenario).pipe(
    Match.when("loading", (): StoryZeroView => ({ current: [], details: UNKNOWN })),
    Match.when("error", (): StoryZeroView => ({ current: [], details: ERRORED })),
    Match.orElse(() => settled(rows())),
  );

const limited = (view: StoryZeroView, args: unknown) =>
  Option.match(numberArg(args, "limit"), {
    onNone: () => view,
    onSome: (limit) =>
      Array.isArray(view.current) ? { ...view, current: Array.take(view.current, limit) } : view,
  });

const storyView = (scenario: LiveScenario) =>
  Match.value(scenario).pipe(
    Match.when("loading", (): StoryZeroView => ({ current: undefined, details: UNKNOWN })),
    Match.when("error", (): StoryZeroView => ({ current: undefined, details: ERRORED })),
    Match.when("empty", () => settled(liveStory([]))),
    Match.when("populated", () => settled(liveStory(liveParticipantIds(3)))),
    Match.when("many", () => settled(liveStory(liveParticipantIds(8)))),
    Match.exhaustive,
  );

const sourceKind = (args: unknown) =>
  stringArg(args, "kind") === "decision" ? ("decision" as const) : ("conversation" as const);

export const liveStoryViews = ({
  scenario,
  deletedMessageIds = [],
  memo = "ready",
  extra,
}: LiveStoryZeroOptions) => {
  const views = new Map<string, StoryZeroView>();

  const keptIds = (args: unknown, field: string) =>
    Array.filter(idsArg(args, field), (id) => !deletedMessageIds.includes(id));

  const build = (queryName: string, args: unknown): StoryZeroView =>
    Option.getOrElse(
      Option.flatMap(Option.fromNullable(extra), (custom) => custom(queryName, args)),
      () =>
        Match.value(queryName).pipe(
          Match.when("stories.sources", () =>
            limited(
              scenarioRows(scenario, (count) => liveSources(sourceKind(args), count)),
              args,
            ),
          ),
          Match.when("circleChat.relatedCard", () =>
            settled(liveRelatedCard(stringArg(args, "postId"))),
          ),
          Match.when("stories.byId", () => storyView(scenario)),
          Match.when("people.person", () => settled(livePerson(stringArg(args, "memberId")))),
          Match.when("citations.citedSource", () =>
            settled(liveCitedDecision(stringArg(args, "ref"))),
          ),
          Match.when("stories.activity", () => scenarioRows(scenario, () => liveActivityRows())),
          Match.when("stories.settled", () => scenarioRows(scenario, liveSettledRows)),
          Match.when("stories.runMessages", () =>
            runView(scenario, () => runMessagesFor(keptIds(args, "messageIds"), memo)),
          ),
          Match.when("people.dmMessagesByIds", () =>
            runView(scenario, () => liveDmRunMessages(keptIds(args, "ids"))),
          ),
          Match.when("ai.messagesByIds", () =>
            runView(scenario, () => liveAgentRunMessages(keptIds(args, "ids"))),
          ),
          Match.when("ai.conversation", () =>
            settled(liveAgentConversation(stringArg(args, "id"))),
          ),
          Match.when("circles.byId", () => settled(liveCircle(stringArg(args, "circleId")))),
          Match.when("connect.forCircle", () => settled(undefined)),
          Match.when("memberProfile.byMember", () => settled(null)),
          Match.orElse((): StoryZeroView => ({ current: undefined, details: UNKNOWN })),
        ),
    );

  return (queryName: string | undefined, args: unknown) => {
    const name = queryName ?? "";
    const key = `${name}:${JSON.stringify(args)}`;
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = build(name, args);
    views.set(key, view);

    return view;
  };
};
