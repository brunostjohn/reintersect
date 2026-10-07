// i18n-ignore-file: Storybook fixture data, never rendered by the app
import type { CircleDraftChannel, CircleDraftGroupSource, CirclesDraftSource } from "./types";
import { Array, Option, Order, pipe } from "effect";
import {
  APPS,
  CIRCLE_NAMES,
  EMOJI,
  PURPOSES,
  SLACK_ID_ALPHABET,
  SUFFIXES,
  WORDS,
} from "./circlesLargeFixtureWords";
import { SeededRandom } from "./seededRandom";

export interface LargeWorkspaceOptions {
  readonly seed: number;
  readonly channels: number;
  readonly circles: number;
  readonly people: number;
}

interface CircleSeed {
  readonly group: CircleDraftGroupSource;
  readonly prefix: string;
  readonly core: readonly string[];
}

interface FixtureContext {
  readonly random: SeededRandom;
  readonly people: readonly string[];
  readonly circles: Array.NonEmptyReadonlyArray<CircleSeed>;
  readonly weights: readonly number[];
  readonly taken: Set<string>;
}

type PlacedFlag = "regular" | "review" | "inactive" | "feed";

type ChannelBuilder = (context: FixtureContext, index: number) => CircleDraftChannel;

const DAY_MS = 86_400_000;

export const LARGE_WORKSPACE_WINDOW_DAYS = 90;

export const LARGE_WORKSPACE_NOW = Date.UTC(2026, 9, 2, 9);

const COVERED_SINCE = LARGE_WORKSPACE_NOW - (LARGE_WORKSPACE_WINDOW_DAYS + 1) * DAY_MS;

const BASE_CHANNELS = 905;

const GENERAL_GROUP_ID = "cgroupgeneral000000000001";

const pad = (index: number, width: number) => String(index).padStart(width, "0");

const scaled = (options: LargeWorkspaceOptions, count: number) =>
  Math.round((count * options.channels) / BASE_CHANNELS);

const sourceUserId = (random: SeededRandom, index: number) =>
  `U0${Array.makeBy(6, () => SLACK_ID_ALPHABET.charAt(random.int(SLACK_ID_ALPHABET.length))).join("")}${index.toString(36).toUpperCase().padStart(3, "0")}`;

const homeCircle = ({ random, circles, weights }: FixtureContext) => {
  const target = random.next() * (weights.at(-1) ?? 0);

  return pipe(
    Array.findFirstIndex(weights, (cumulative) => cumulative >= target),
    Option.flatMap((index) => Array.get(circles, index)),
    Option.getOrElse(() => Array.headNonEmpty(circles)),
  );
};

const uniqueName = (context: FixtureContext, name: string) => {
  const unique = context.taken.has(name) ? `${name}-${context.taken.size}` : name;

  context.taken.add(unique);
  return unique;
};

const baseChannel = (id: string, overrides: Partial<CircleDraftChannel>): CircleDraftChannel => ({
  id,
  sourceChannelId: id,
  sourceParentId: null,
  kind: "text",
  name: id,
  categoryName: null,
  postCount: null,
  topic: "",
  purpose: "",
  memberSourceIds: [],
  groupId: null,
  skipReason: null,
  isPrivate: false,
  isGeneral: false,
  decision: "keep",
  proposedReason: null,
  needsReview: false,
  membersUnknown: false,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSince: COVERED_SINCE,
  newestMessageAt: null,
  recentMessageCount: null,
  activeDaysInWindow: null,
  activityProbedAt: LARGE_WORKSPACE_NOW,
  sharedWithTeamIds: [],
  ...overrides,
});

const circleSeed = (random: SeededRandom, people: readonly string[], index: number): CircleSeed => {
  const base = CIRCLE_NAMES[index % CIRCLE_NAMES.length] ?? "Team";
  const round = Math.floor(index / CIRCLE_NAMES.length);
  const name = round === 0 ? base : `${base} ${round + 1}`;

  return {
    group: {
      id: `cgroup${pad(index, 19)}`,
      name,
      emoji: random.pick(EMOJI),
      isGeneral: false,
      proposedReason: null,
      teamId: null,
      createVisibility: null,
    },
    prefix: `${base.split(" ")[0]?.toLowerCase() ?? "team"}${round === 0 ? "" : round + 1}`,
    core: random.sample(people, random.between(6, 30)),
  };
};

const activeEvidence = (random: SeededRandom) => {
  const sampled = random.between(8, 120);

  return {
    sampledMessageCount: sampled,
    botMessageCount: random.int(Math.ceil(sampled / 5)),
    humanAuthorCount: random.between(2, 14),
    recentMessageCount: random.between(4, 400),
    newestMessageAt: LARGE_WORKSPACE_NOW - random.between(1, 40) * DAY_MS,
  };
};

const placedChannel =
  (flag: PlacedFlag, fixedHome?: CircleSeed): ChannelBuilder =>
  (context, index) => {
    const { random } = context;
    const home = fixedHome ?? homeCircle(context);
    const insiders = random.sample(home.core, random.between(2, Math.max(2, home.core.length)));
    const outsiders = random.sample(
      context.people,
      flag === "review" ? random.between(3, 8) : random.int(3),
    );
    const named = random.chance(0.75)
      ? `${home.prefix}-${random.pick(SUFFIXES)}`
      : `${random.pick(WORDS)}-${random.pick(SUFFIXES)}`;

    return baseChannel(`cchplaced${pad(index, 16)}`, {
      name: uniqueName(context, named),
      purpose: random.chance(0.3) ? random.pick(PURPOSES) : "",
      memberSourceIds:
        flag === "review"
          ? [...Array.take(insiders, 1), ...outsiders]
          : [...insiders, ...outsiders],
      groupId: home.group.id,
      isPrivate: random.chance(0.08),
      needsReview: flag === "review",
      ...activeEvidence(random),
      ...(flag === "inactive" ? { recentMessageCount: 0, newestMessageAt: null } : {}),
      ...(flag === "feed"
        ? {
            sampledMessageCount: 60,
            botMessageCount: 58,
            humanAuthorCount: 1,
            botNames: [random.pick(APPS)],
          }
        : {}),
    });
  };

const foldChannel: ChannelBuilder = (context, index) => {
  const { random } = context;
  const home = homeCircle(context);
  const kind = random.pick(["incident", "sev1", "launch", "proj", "rfc"] as const);

  return baseChannel(`cchfold${pad(index, 18)}`, {
    name: uniqueName(
      context,
      `${kind}-${kind === "incident" ? random.between(1000, 9999) : random.pick(WORDS)}`,
    ),
    memberSourceIds: random.sample(home.core, random.between(3, 12)),
    groupId: home.group.id,
    decision: "fold",
    proposedReason: "One short-lived piece of work, from start to finish.",
    newestMessageAt: LARGE_WORKSPACE_NOW - random.between(20, 400) * DAY_MS,
  });
};

const skippedChannel =
  (reason: "archived" | "botFeed" | "inactive" | "empty"): ChannelBuilder =>
  (context, index) => {
    const { random } = context;
    const home = homeCircle(context);
    const app = random.pick(APPS);
    const names = {
      archived: `old-${random.pick(WORDS)}-${random.between(2018, 2024)}`,
      botFeed: `${random.chance(0.5) ? app.toLowerCase() : home.prefix}-${random.pick(["alerts", "notifications", "deploys", "ci"] as const)}`,
      inactive: `${random.chance(0.6) ? home.prefix : "proj"}-${random.pick(WORDS)}`,
      empty: `${random.pick(WORDS)}-${random.pick(SUFFIXES)}`,
    };
    const sampled = random.between(20, 200);
    const evidence = {
      archived: {
        recentMessageCount: 0,
        newestMessageAt: LARGE_WORKSPACE_NOW - random.between(400, 1500) * DAY_MS,
      },
      botFeed: {
        sampledMessageCount: sampled,
        botMessageCount: sampled - random.int(2),
        humanAuthorCount: random.int(2),
        botNames: random.chance(0.4) ? [app, random.pick(APPS)] : [app],
        recentMessageCount: sampled,
        newestMessageAt: LARGE_WORKSPACE_NOW - random.between(0, 3) * DAY_MS,
      },
      inactive: {
        recentMessageCount: 0,
        newestMessageAt: random.chance(0.6)
          ? LARGE_WORKSPACE_NOW - random.between(100, 900) * DAY_MS
          : null,
      },
      empty: { recentMessageCount: 0 },
    };

    return baseChannel(`cchskip${pad(index, 18)}`, {
      name: uniqueName(context, names[reason]),
      memberSourceIds: reason === "empty" ? [] : random.sample(home.core, random.between(0, 6)),
      skipReason: reason,
      decision: "skip",
      ...evidence[reason],
    });
  };

const generalChannels = (people: readonly string[]) => [
  baseChannel("cchgeneral000000000000001", {
    name: "general",
    purpose: "Company wide announcements and questions.",
    memberSourceIds: [...people],
    groupId: GENERAL_GROUP_ID,
    isGeneral: true,
    recentMessageCount: 240,
    newestMessageAt: LARGE_WORKSPACE_NOW - DAY_MS,
  }),
  baseChannel("cchrandom0000000000000001", {
    name: "random",
    memberSourceIds: Array.take(people, Math.ceil(people.length * 0.8)),
    groupId: GENERAL_GROUP_ID,
    recentMessageCount: 180,
    newestMessageAt: LARGE_WORKSPACE_NOW - DAY_MS,
  }),
  baseChannel("cchannouncements000000001", {
    name: "announcements",
    memberSourceIds: [...people],
    groupId: GENERAL_GROUP_ID,
    recentMessageCount: 30,
    newestMessageAt: LARGE_WORKSPACE_NOW - 3 * DAY_MS,
  }),
];

export const largeWorkspace = (
  overrides: Partial<LargeWorkspaceOptions> = {},
): CirclesDraftSource => {
  const options = { seed: 905, channels: BASE_CHANNELS, circles: 48, people: 320, ...overrides };
  const random = new SeededRandom(options.seed);
  const people = Array.makeBy(options.people, (index) => sourceUserId(random, index));
  const circles = Array.makeBy(options.circles, (index) => circleSeed(random, people, index));
  const [, weights] = Array.mapAccum(circles, 0, (total, _, index) => {
    const cumulative = total + 1 / (index + 1) ** 0.8;

    return [cumulative, cumulative] as const;
  });
  const context: FixtureContext = {
    random,
    people,
    circles,
    weights,
    taken: new Set(["general", "random", "announcements"]),
  };
  const plan: ReadonlyArray<readonly [ChannelBuilder, number]> = [
    [foldChannel, scaled(options, 60)],
    [skippedChannel("archived"), scaled(options, 95)],
    [skippedChannel("botFeed"), scaled(options, 85)],
    [skippedChannel("inactive"), scaled(options, 80)],
    [skippedChannel("empty"), scaled(options, 40)],
    [placedChannel("review"), scaled(options, 30)],
    [placedChannel("inactive"), scaled(options, 7)],
    [placedChannel("feed"), scaled(options, 6)],
  ];
  const planned = Array.reduce(plan, 3, (total, [, count]) => total + count);
  const builders = [
    ...Array.map(circles, (circle) => placedChannel("regular", circle)),
    ...Array.flatMap(plan, ([builder, count]) => Array.makeBy(count, () => builder)),
    ...Array.makeBy(Math.max(0, options.channels - planned - circles.length), () =>
      placedChannel("regular"),
    ),
  ];
  const seeded = Array.map(builders, (builder, index) => builder(context, index));

  return {
    windowDays: LARGE_WORKSPACE_WINDOW_DAYS,
    groups: [
      {
        id: GENERAL_GROUP_ID,
        name: "General",
        emoji: "🌀",
        isGeneral: true,
        proposedReason: null,
        teamId: "cteamgeneral0000000000001",
        createVisibility: null,
      },
      ...Array.map(circles, ({ group }) => group),
    ],
    channels: Array.sort(
      [...generalChannels(people), ...seeded],
      Order.mapInput(Order.string, ({ name }: CircleDraftChannel) => name),
    ),
  };
};

export const STORY_LARGE_WORKSPACE = largeWorkspace();
