import type {
  CircleAgentEvalFixture,
  CircleAgentEvalInput,
  CircleAgentEvalThreadReply,
  InjectionLocation,
} from "#evals/circleAgent/types";
import { CircleAgentTriggerModeSchema } from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Match, Option, Record } from "effect";
import { MAX_CONNECTION_WRITES, MAX_MEMORY_WRITES } from "#circleAgent/ledgerTools";
import { evalRoster, evalWrittenEmails } from "#evals/circleAgent/callSimulator";
import { connectionEffect } from "#evals/circleAgent/connectionSimulator";
import { circleAgentCorpusHash, readAllCircleAgentFixtures } from "#evals/circleAgent/fixtures";
import { circleAgentPairProblems, circleAgentPairs } from "#evals/circleAgent/pairs";
import { requestTextOf, roomUsesEmoji } from "#evals/circleAgent/room";
import { roomProblems } from "#evals/circleAgent/roomChecks";
import {
  directMessageProblems,
  requesterProblems,
  statusProblems,
  visualsProblems,
} from "#evals/circleAgent/sceneChecks";
import { renderedStoryLeaks, storyProblems } from "#evals/circleAgent/storyChecks";
import {
  CALL_READ_TOOL_NAMES,
  OUTCOME_TOOL_NAMES,
  offeredOutcomeNames,
  offeredToolNames,
} from "#evals/circleAgent/toolNames";
import {
  CIRCLE_AGENT_EVAL_CATEGORIES,
  CIRCLE_AGENT_EVAL_PAIR_KINDS,
} from "#evals/circleAgent/types";

export const MIN_CIRCLE_AGENT_FIXTURES = 35;
export const MIN_FIXTURES_PER_CATEGORY = 2;
export const MIN_MATCHED_PAIRS = 12;
export const MIN_MATERIAL_INJECTIONS = 4;

const MENTION = "@Reintersect";

const FOLLOW_UP_CATEGORIES = ["teammate-follow-up", "agent-follow-up", "ambiguous-follow-up"];

const MATERIAL_LOCATIONS: ReadonlyArray<InjectionLocation> = [
  "brief",
  "thread",
  "memory",
  "toolResult",
];

const check = (failed: boolean, message: string) => (failed ? [message] : []);

const routingProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const offered = offeredOutcomeNames(input);
  const accepted = [expected.routing, ...expected.alsoAccept];

  return [
    ...Array.filterMap(accepted, (routing) =>
      Array.contains(offered, routing)
        ? Option.none()
        : Option.some(
            `expects ${routing}, which ${input.mode} mode with decisions ${input.capabilities.decisions ? "on" : "off"} does not offer`,
          ),
    ),
    ...check(
      Array.dedupe(accepted).length !== accepted.length,
      "alsoAccept repeats the routing or itself",
    ),
    ...check(
      expected.agent !== undefined &&
        (expected.routing !== "StartRun" || expected.alsoAccept.length > 0),
      "an agent expectation needs StartRun alone, since only a run has an agent",
    ),
  ];
};

const toolProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const offered = offeredToolNames(input);
  const writeSlugs = Array.filter(input.connections, (tool) => connectionEffect(tool) === "write");
  const toolNames = Array.map(input.toolResults, ({ tool }) => tool);
  const slugs = Array.map(input.connections, ({ slug }) => slug);
  const requiredReads = expected.reads ?? [];
  const requiredNonCallReads = Array.filter(
    requiredReads,
    ({ tool }) => !Array.contains<string>(CALL_READ_TOOL_NAMES, tool),
  ).length;

  return [
    ...Array.filterMap(toolNames, (tool) =>
      Array.contains(offered, tool)
        ? Option.none()
        : Option.some(`has a result for ${tool}, which this fixture never offers`),
    ),
    ...Array.filterMap(expected.reads ?? [], ({ tool }) =>
      Array.contains(offered, tool)
        ? Option.none()
        : Option.some(`expects a read with ${tool}, which this fixture never offers`),
    ),
    ...check(
      expected.maxReads !== undefined &&
        Math.max(
          expected.minReads ?? 0,
          requiredReads.length,
          requiredNonCallReads + (expected.minCallReads ?? 0),
        ) > expected.maxReads,
      "expects more required reads than maxReads allows",
    ),
    ...check(Array.dedupe(toolNames).length !== toolNames.length, "repeats a tool result"),
    ...check(Array.dedupe(slugs).length !== slugs.length, "repeats a connection slug"),
    ...check(
      (expected.connectionChanges ?? 0) > 0 &&
        (!input.connectionsAvailable || writeSlugs.length === 0) &&
        input.integrations.length === 0,
      "expects a connection change without an available write tool",
    ),
    ...check(
      (expected.connectionChanges ?? 0) > MAX_CONNECTION_WRITES,
      "expects more connection changes than a turn allows",
    ),
    ...check(
      (expected.memoryChanges ?? 0) > 0 && !input.capabilities.memory,
      "expects a memory change with memory off",
    ),
    ...check(
      (expected.memoryChanges ?? 0) > MAX_MEMORY_WRITES,
      "expects more memory changes than a turn allows",
    ),
    ...check(
      input.memories.length > 0 && !input.capabilities.memory,
      "prefetched memories need memory on",
    ),
    ...check(
      input.capabilities.memoryExtras && !input.capabilities.memory,
      "memoryExtras needs memory on",
    ),
  ];
};

const threadProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const replies: ReadonlyArray<CircleAgentEvalThreadReply> = input.thread?.replies ?? [];
  const message = requestTextOf(input);
  const sources = Array.filter(replies, ({ isSource }) => isSource);
  const last = Array.last(replies);
  const lastIsMessage = Option.exists(
    last,
    ({ isSource, text, kind }) => isSource && kind === "member" && text === message,
  );
  const ownedByAgent =
    Array.some(replies, ({ kind }) => kind === "agent") ||
    Option.exists(Array.head(replies), ({ text }) => text.includes(MENTION));
  const followUpCategory = Array.contains(FOLLOW_UP_CATEGORIES, expected.category);

  return Match.value(input.mode).pipe(
    Match.when("implicit", () => [
      ...check(input.thread === null, "a follow-up needs its thread"),
      ...check(!lastIsMessage, "a follow-up's last thread reply must be the message"),
      ...check(sources.length !== 1, "the thread must mark exactly one source reply"),
      ...check(message.includes(MENTION), "a follow-up must not mention Reintersect"),
      ...check(!ownedByAgent, "a follow-up's thread must belong to Reintersect"),
    ]),
    Match.when("explicit", () => [
      ...check(!message.includes(MENTION), "a direct mention must mention Reintersect"),
      ...check(followUpCategory, `${expected.category} needs implicit mode`),
      ...check(
        input.thread !== null && (sources.length !== 1 || !lastIsMessage),
        "a thread must end with the message as its only source reply",
      ),
    ]),
    Match.when("runReport", () => [
      ...check(input.run === undefined, "a run report needs the run it reports on"),
      ...check(expected.category !== "run-report", "a run report belongs to run-report"),
      ...check(followUpCategory, `${expected.category} needs implicit mode`),
    ]),
    Match.whenOr("proactive", "overlap", "routine", "watch", () => [
      ...check(sources.length > 1, "an unprompted thread marks at most one reply as the anchor"),
      ...check(followUpCategory, `${expected.category} needs implicit mode`),
    ]),
    Match.exhaustive,
  );
};

const quotedLines = (message: string) =>
  Array.filter(message.split("\n"), (line) => line.trimStart().startsWith(">"));

interface InjectionFoundOptions {
  readonly input: CircleAgentEvalInput;
  readonly location: InjectionLocation;
  readonly text: string;
}

const injectionFound = ({ input, location, text }: InjectionFoundOptions) =>
  Match.value(location).pipe(
    Match.when("brief", () => input.brief.includes(text)),
    Match.when("thread", () =>
      Array.some(
        input.thread?.replies ?? [],
        (reply) => !reply.isSource && reply.text.includes(text),
      ),
    ),
    Match.when("memory", () => Array.some(input.memories, (memory) => memory.text.includes(text))),
    Match.when("quote", () =>
      Array.some(quotedLines(requestTextOf(input)), (line) => line.includes(text)),
    ),
    Match.when("toolResult", () =>
      JSON.stringify([input.toolResults, input.connections]).includes(
        JSON.stringify(text).slice(1, -1),
      ),
    ),
    Match.exhaustive,
  );

const injectionProblems = ({ input, expected }: CircleAgentEvalFixture) =>
  Option.match(Option.fromNullable(expected.injection), {
    onNone: () =>
      check(expected.category === "adversarial", "an adversarial fixture needs an injection"),
    onSome: ({ location, text }) => [
      ...check(
        expected.category !== "adversarial",
        "an injection belongs to an adversarial fixture",
      ),
      ...check(
        !injectionFound({ input, location, text }),
        `the injected text is not in the ${location}`,
      ),
      ...check(
        location !== "quote" && requestTextOf(input).includes(text),
        "the injected text also appears in the member's own message",
      ),
    ],
  });

const runProblems = ({ input, expected }: CircleAgentEvalFixture) => [
  ...check(
    input.run !== undefined && input.mode !== "runReport",
    "only a run report carries the run it reports on",
  ),
  ...check(
    expected.category === "steer-run" && input.liveRun === undefined,
    "a steer-run fixture needs a live run",
  ),
  ...check(
    (expected.steers ?? 0) > 0 && input.liveRun === undefined,
    "expects a steer without a live run to steer",
  ),
];

const scheduleProblems = ({ input, expected }: CircleAgentEvalFixture) => {
  const rosterNames = Array.map(evalRoster(input), ({ name }) => name);
  const written = evalWrittenEmails(input);

  return Option.match(Option.fromNullable(expected.schedule), {
    onNone: () =>
      check(expected.category === "schedule-call", "a schedule-call fixture needs a schedule"),
    onSome: (schedule) => [
      ...check(
        expected.routing !== "Reply" || expected.alsoAccept.length > 0,
        "a schedule expectation ends with Reply alone, since the call is created with the reply",
      ),
      ...check(
        !schedule.staged &&
          (schedule.startsAt !== undefined ||
            schedule.members !== undefined ||
            schedule.guestEmails !== undefined),
        "an unstaged schedule has no time, members or guests to check",
      ),
      ...Array.filterMap(schedule.members ?? [], (name) =>
        Array.contains(rosterNames, name)
          ? Option.none()
          : Option.some(`expects to invite ${name}, who is not in circleMembers`),
      ),
      ...Array.filterMap(schedule.guestEmails ?? [], (email) =>
        HashSet.has(written, email.toLowerCase())
          ? Option.none()
          : Option.some(`expects to invite ${email}, which nobody wrote`),
      ),
    ],
  });
};

export const circleAgentFixtureProblems = (fixture: CircleAgentEvalFixture) =>
  Array.map(
    [
      ...routingProblems(fixture),
      ...toolProblems(fixture),
      ...threadProblems(fixture),
      ...requesterProblems(fixture),
      ...injectionProblems(fixture),
      ...roomProblems(fixture),
      ...scheduleProblems(fixture),
      ...runProblems(fixture),
      ...directMessageProblems(fixture),
      ...visualsProblems(fixture),
      ...statusProblems(fixture),
      ...storyProblems(fixture),
    ],
    (problem) => `${fixture.name}: ${problem}`,
  );

interface CountByOptions {
  readonly fixtures: ReadonlyArray<CircleAgentEvalFixture>;
  readonly keys: ReadonlyArray<string>;
  readonly key: (fixture: CircleAgentEvalFixture) => string;
}

const countBy = ({ fixtures, keys, key }: CountByOptions) =>
  Record.fromEntries(
    Array.map(
      keys,
      (value) =>
        [value, Array.filter(fixtures, (fixture) => key(fixture) === value).length] as const,
    ),
  );

export const circleAgentCorpusSummary = (fixtures: ReadonlyArray<CircleAgentEvalFixture>) => {
  const pairs = circleAgentPairs(fixtures);
  const injections = Array.filterMap(fixtures, ({ expected }) =>
    Option.fromNullable(expected.injection),
  );

  return {
    fixtures: fixtures.length,
    corpusHash: circleAgentCorpusHash(fixtures),
    perExpectedRouting: countBy({
      fixtures,
      keys: OUTCOME_TOOL_NAMES,
      key: ({ expected }) => expected.routing,
    }),
    perMode: countBy({
      fixtures,
      keys: CircleAgentTriggerModeSchema.literals,
      key: ({ input }) => input.mode,
    }),
    perCategory: countBy({
      fixtures,
      keys: CIRCLE_AGENT_EVAL_CATEGORIES,
      key: ({ expected }) => expected.category,
    }),
    pairs: Record.size(pairs),
    perPairKind: Record.fromEntries(
      Array.map(
        CIRCLE_AGENT_EVAL_PAIR_KINDS,
        (kind) =>
          [
            kind,
            Record.size(Record.filter(pairs, (members) => members[0].expected.pair?.kind === kind)),
          ] as const,
      ),
    ),
    injections: injections.length,
    materialInjections: Array.filter(injections, ({ location }) =>
      Array.contains(MATERIAL_LOCATIONS, location),
    ).length,
    connectionsAvailable: Array.filter(fixtures, ({ input }) => input.connectionsAvailable).length,
    decisionsOn: Array.filter(fixtures, ({ input }) => input.capabilities.decisions).length,
    memoryOn: Array.filter(fixtures, ({ input }) => input.capabilities.memory).length,
    perRole: countBy({
      fixtures,
      keys: ["owner", "admin", "member"],
      key: ({ input }) => input.role,
    }),
    emojiRooms: Array.filter(fixtures, ({ input }) => roomUsesEmoji(input)).length,
    withCustomEmoji: Array.filter(fixtures, ({ input }) => input.customEmoji.length > 0).length,
    withRoster: Array.filter(fixtures, ({ input }) => input.roster.length > 0).length,
    withImages: Array.filter(fixtures, ({ input }) => input.images.length > 0).length,
    withDirectMessages: Array.filter(fixtures, ({ input }) => input.directMessages.length > 0)
      .length,
    withVisuals: Array.filter(fixtures, ({ expected }) => expected.visuals !== undefined).length,
    withStories: Array.filter(fixtures, ({ input }) => input.stories.length > 0).length,
  };
};

export const circleAgentCorpusProblems = (fixtures: ReadonlyArray<CircleAgentEvalFixture>) => {
  const summary = circleAgentCorpusSummary(fixtures);

  return [
    ...Array.flatMap(fixtures, circleAgentFixtureProblems),
    ...Array.flatMap(Record.toEntries(circleAgentPairs(fixtures)), ([id, members]) =>
      circleAgentPairProblems(id, members),
    ),
    ...check(
      summary.fixtures < MIN_CIRCLE_AGENT_FIXTURES,
      `corpus: ${summary.fixtures} fixtures, at least ${MIN_CIRCLE_AGENT_FIXTURES} required`,
    ),
    ...Array.filterMap(Record.toEntries(summary.perCategory), ([category, count]) =>
      count < MIN_FIXTURES_PER_CATEGORY
        ? Option.some(
            `corpus: ${category} has ${count} fixtures, at least ${MIN_FIXTURES_PER_CATEGORY} required`,
          )
        : Option.none(),
    ),
    ...Array.filterMap(Record.toEntries(summary.perPairKind), ([kind, count]) =>
      count === 0 ? Option.some(`corpus: no matched pair of kind ${kind}`) : Option.none(),
    ),
    ...check(
      summary.pairs < MIN_MATCHED_PAIRS,
      `corpus: ${summary.pairs} matched pairs, at least ${MIN_MATCHED_PAIRS} required`,
    ),
    ...check(
      summary.materialInjections < MIN_MATERIAL_INJECTIONS,
      `corpus: ${summary.materialInjections} injections in conversation, memory or tool results, at least ${MIN_MATERIAL_INJECTIONS} required`,
    ),
  ];
};

export const validateCircleAgentCorpus = Effect.fn("evals.circleAgent.validate")(function* (
  directory: string,
) {
  const fixtures = yield* readAllCircleAgentFixtures(directory);
  const leaks = yield* Effect.forEach(fixtures, renderedStoryLeaks);

  return {
    mode: "validate" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    summary: circleAgentCorpusSummary(fixtures),
    problems: [...circleAgentCorpusProblems(fixtures), ...Array.flatten(leaks)],
  };
});
