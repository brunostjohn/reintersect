import type { ChatImportChannelKind } from "#types";
import type { ChannelFeatures, FeatureSet, GroupingChannel, GroupingPerson } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, FastCheck, HashSet, Option, Order, pipe } from "effect";
import { provenBotFeed } from "./botFeeds.ts";
import { buildFeatures } from "./features.ts";

const DAY_MS = 86_400_000;

const NOW = Date.UTC(2026, 9, 1);

const person = (sourceUserId: string, fields: Partial<GroupingPerson> = {}): GroupingPerson => ({
  sourceUserId,
  isBot: false,
  isDeleted: false,
  ...fields,
});

const PEOPLE = [
  person("U1"),
  person("U2"),
  person("U3"),
  person("B1", { isBot: true }),
  person("B2", { isBot: true, isDeleted: true }),
  person("B3", { isBot: true }),
  person("D1", { isDeleted: true }),
  person("D2", { isDeleted: true }),
  person("D3", { isDeleted: true }),
  person("D4", { isDeleted: true }),
];

const channel = (
  fields: Partial<GroupingChannel> & Pick<GroupingChannel, "sourceChannelId" | "name">,
): GroupingChannel => ({
  topic: "",
  purpose: "",
  memberCount: 3,
  activeDaysInWindow: 3,
  recentMessageCount: null,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds: ["U1", "U2", "U3"],
  sourceCreatedAtMs: null,
  newestMessageAtMs: NOW,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSinceMs: null,
  membersUnknown: false,
  kind: "text",
  categoryName: null,
  ...fields,
});

const WINDOW_DAYS = 90;

const WINDOW_START = NOW - WINDOW_DAYS * DAY_MS;

const DISCORD_KINDS: ReadonlyArray<ChatImportChannelKind> = [
  "text",
  "announcement",
  "forum",
  "media",
  "voice",
  "stage",
];

const build = (
  channels: ReadonlyArray<GroupingChannel>,
  people: ReadonlyArray<GroupingPerson> = PEOPLE,
) =>
  buildFeatures({ providerLabel: "Slack", channels, people, nowMs: NOW, windowDays: WINDOW_DAYS });

const only = (fields: Parameters<typeof channel>[0]) =>
  Option.getOrThrow(Array.head(build([channel(fields)]).features));

const placement = (feature: ChannelFeatures) => ({
  role: feature.role,
  skipReason: feature.skipReason,
});

const skippedAs = (reason: string) => ({ role: "skip", skipReason: Option.some(reason) });

const placedAs = (role: string) => ({ role, skipReason: Option.none() });

const membershipUnknown = (feature: ChannelFeatures) =>
  feature.channel.membersUnknown ||
  (Array.isEmptyReadonlyArray(feature.channel.memberSourceIds) &&
    (feature.channel.memberCount ?? 0) > 0);

const roleOf = (set: FeatureSet, sourceChannelId: string) =>
  Option.map(
    Array.findFirst(set.features, (feature) => feature.channel.sourceChannelId === sourceChannelId),
    placement,
  );

describe("buildFeatures ordering", () => {
  it("sorts channels by sourceChannelId and indexes them by position", () => {
    const set = build([
      channel({ sourceChannelId: "C3", name: "web" }),
      channel({ sourceChannelId: "C1", name: "payments" }),
      channel({ sourceChannelId: "C2", name: "general", isGeneral: true }),
    ]);

    expect(set.features.map((feature) => feature.channel.sourceChannelId)).toEqual([
      "C1",
      "C2",
      "C3",
    ]);
    expect(set.features.map((feature) => feature.index)).toEqual([0, 1, 2]);
    expect(set.general).toEqual(Option.some(1));
  });

  it("reports no general channel when none is flagged", () => {
    expect(build([channel({ sourceChannelId: "C1", name: "payments" })]).general).toEqual(
      Option.none(),
    );
  });

  it("counts people who are neither bots nor deactivated", () => {
    expect(build([]).humanPeopleCount).toBe(3);
  });

  it("tokenizes the channel name", () => {
    const feature = only({ sourceChannelId: "C1", name: "team-be-payments" });

    expect(feature.prefix).toEqual(Option.some("team"));
    expect(feature.tokens).toEqual(["backend", "payments"]);
  });
});

describe("buildFeatures membership", () => {
  it("keeps only known human members and excludes external member ids", () => {
    const feature = only({
      sourceChannelId: "C1",
      name: "payments",
      memberSourceIds: ["U1", "B1", "D1", "EXT1", "U2"],
    });

    expect(feature.humanMembers).toEqual(["U1", "U2"]);
  });

  it("keeps a counted channel whose member ids are unknown in the graph without members", () => {
    const feature = only({
      sourceChannelId: "C1",
      name: "design",
      memberCount: 40,
      memberSourceIds: [],
      activeDaysInWindow: null,
    });

    expect(feature.humanMembers).toEqual([]);
    expect(feature.activitySignal).toBe("unknown");
    expect(placement(feature)).toEqual(placedAs("graph"));
  });

  it.each([
    ["a failed member fetch", { membersUnknown: true, memberCount: 0, memberSourceIds: [] }],
    [
      "a failed member fetch with no count",
      { membersUnknown: true, memberCount: null, memberSourceIds: [] },
    ],
    ["a counted channel without member ids", { memberCount: 12, memberSourceIds: [] }],
  ])("never calls %s empty", (_, fields) => {
    expect(placement(only({ sourceChannelId: "C1", name: "design", ...fields }))).toEqual(
      placedAs("graph"),
    );
  });
});

describe("buildFeatures activity", () => {
  it("skips an exported channel with no active days in the window as inactive", () => {
    const feature = only({ sourceChannelId: "C1", name: "payments", activeDaysInWindow: 0 });

    expect(feature.activitySignal).toBe("inactive");
    expect(placement(feature)).toEqual(skippedAs("inactive"));
  });

  it("places an OAuth channel with no messages when search covered only part of the window", () => {
    const feature = only({
      sourceChannelId: "C1",
      name: "payments",
      activeDaysInWindow: null,
      recentMessageCount: 0,
      activityCoveredSinceMs: WINDOW_START + 10 * DAY_MS,
    });

    expect(feature.activitySignal).toBe("unknown");
    expect(placement(feature)).toEqual(placedAs("graph"));
  });

  it("skips an OAuth channel with no messages when search covered the whole window", () => {
    const feature = only({
      sourceChannelId: "C1",
      name: "payments",
      activeDaysInWindow: null,
      recentMessageCount: 0,
      activityCoveredSinceMs: WINDOW_START - DAY_MS,
    });

    expect(feature.activitySignal).toBe("inactive");
    expect(placement(feature)).toEqual(skippedAs("inactive"));
  });

  it.each([
    ["a mostly deactivated membership", "", "", ["U1", "D1", "D2", "D3", "D4"]],
    ["a lone undescribed member", "", "", ["U1", "B1", "EXT1"]],
    ["a described lone member", "Payments chat", "", ["U1"]],
    ["several people", "", "", ["U1", "U2"]],
  ])("places %s when activity is unknown", (_, topic, purpose, memberSourceIds) => {
    const feature = only({
      sourceChannelId: "C1",
      name: "payments",
      topic,
      purpose,
      activeDaysInWindow: null,
      memberSourceIds,
    });

    expect(feature.activitySignal).toBe("unknown");
    expect(placement(feature)).toEqual(placedAs("graph"));
  });
});

describe("buildFeatures bot feeds", () => {
  it("skips a webhook feed proven by authorship that has no app member", () => {
    expect(
      placement(
        only({
          sourceChannelId: "C1",
          name: "deploys",
          sampledMessageCount: 40,
          botMessageCount: 40,
          humanAuthorCount: 0,
          botNames: ["Deploy Bot"],
        }),
      ),
    ).toEqual(skippedAs("botFeed"));
  });

  it("places incidents where three people discuss the alerts", () => {
    expect(
      placement(
        only({
          sourceChannelId: "C1",
          name: "incidents",
          purpose: "Alerts from PagerDuty",
          memberSourceIds: ["U1", "U2", "U3", "B1"],
          sampledMessageCount: 30,
          botMessageCount: 20,
          humanAuthorCount: 3,
        }),
      ),
    ).toEqual(placedAs("graph"));
  });

  it("places product updates without evidence or an app member", () => {
    expect(
      placement(only({ sourceChannelId: "C1", name: "product-updates", memberSourceIds: ["U1"] })),
    ).toEqual(placedAs("graph"));
  });

  it("skips sentry with one person and a purpose naming the app", () => {
    expect(
      placement(
        only({
          sourceChannelId: "C1",
          name: "sentry",
          purpose: "Alerts from Sentry",
          memberSourceIds: ["U1"],
        }),
      ),
    ).toEqual(skippedAs("botFeed"));
  });

  it.each([
    ["places a feed name that several people are in", ["U1", "U2", "U3"], placedAs("graph")],
    [
      "places a feed name that several people and an app are in",
      ["U1", "U2", "B1"],
      placedAs("graph"),
    ],
    ["skips a feed name that one person is in", ["U1"], skippedAs("botFeed")],
  ])("%s without authorship evidence", (_, memberSourceIds, expected) => {
    expect(
      placement(only({ sourceChannelId: "C1", name: "payments-alerts", memberSourceIds })),
    ).toEqual(expected);
  });

  it.each([
    ["places it on nine sampled app messages", 9, 9, 0, placedAs("graph")],
    ["skips it on ten sampled messages with one person posting", 10, 9, 1, skippedAs("botFeed")],
    ["places it on ten sampled messages with two people posting", 10, 8, 2, placedAs("graph")],
  ])(
    "a feed name several people are in: %s",
    (_, sampledMessageCount, botMessageCount, humanAuthorCount, expected) => {
      expect(
        placement(
          only({
            sourceChannelId: "C1",
            name: "payments-alerts",
            sampledMessageCount,
            botMessageCount,
            humanAuthorCount,
          }),
        ),
      ).toEqual(expected);
    },
  );

  it.each([
    ["skips a channel where apps outnumber people", ["U1", "B1", "B3"], skippedAs("botFeed")],
    ["places a channel whose second app is deactivated", ["U1", "B1", "B2"], placedAs("graph")],
    ["places a channel with as many apps as people", ["U1", "U2", "B1", "B3"], placedAs("graph")],
  ])("%s", (_, memberSourceIds, expected) => {
    expect(placement(only({ sourceChannelId: "C1", name: "payments", memberSourceIds }))).toEqual(
      expected,
    );
  });
});

describe("buildFeatures liveness and folds", () => {
  const stale = NOW - 30 * DAY_MS;

  it("measures liveness against the newest exported message instead of the clock", () => {
    const set = buildFeatures({
      providerLabel: "Slack",
      channels: [
        channel({ sourceChannelId: "C1", name: "incident-db", newestMessageAtMs: stale }),
        channel({ sourceChannelId: "C2", name: "incident-api", newestMessageAtMs: NOW }),
      ],
      people: PEOPLE,
      nowMs: NOW + 365 * DAY_MS,
      windowDays: 30,
    });

    expect(set.features.map((feature) => feature.live)).toEqual([false, true]);
    expect(set.features.map((feature) => feature.ephemeralToken)).toEqual([
      Option.some("incident"),
      Option.some("incident"),
    ]);
    expect(roleOf(set, "C1")).toEqual(Option.some(placedAs("fold")));
    expect(roleOf(set, "C2")).toEqual(Option.some(placedAs("graph")));
  });

  it("folds archived ephemeral channels even when they are empty bot feeds", () => {
    const feature = only({
      sourceChannelId: "C1",
      name: "incident-db-alerts",
      isArchived: true,
      memberCount: 0,
      memberSourceIds: [],
    });

    expect(feature.live).toBe(false);
    expect(placement(feature)).toEqual(placedAs("fold"));
  });

  it("folds ephemeral channels that never posted", () => {
    expect(
      placement(only({ sourceChannelId: "C1", name: "rfc-042", newestMessageAtMs: null })),
    ).toEqual(placedAs("fold"));
  });
});

describe("buildFeatures role precedence", () => {
  it.each([
    [
      "general beats every skip",
      {
        name: "alerts",
        isGeneral: true,
        isArchived: true,
        memberCount: 0,
        memberSourceIds: [],
        activeDaysInWindow: 0,
      },
      placedAs("general"),
    ],
    [
      "archived beats empty, bot feed and inactive",
      {
        name: "payments-alerts",
        isArchived: true,
        memberCount: 0,
        memberSourceIds: [],
        activeDaysInWindow: 0,
      },
      skippedAs("archived"),
    ],
    [
      "a channel with no members is empty",
      { name: "payments-alerts", memberCount: 0, memberSourceIds: [], activeDaysInWindow: 0 },
      skippedAs("empty"),
    ],
    [
      "members who are all bots, deactivated or external are empty",
      { name: "payments-alerts", memberSourceIds: ["B1", "D1", "EXT1"], activeDaysInWindow: 0 },
      skippedAs("empty"),
    ],
    [
      "a counted channel whose member ids are unknown is not empty",
      { name: "design", memberCount: 40, memberSourceIds: [] },
      placedAs("graph"),
    ],
    [
      "an uncounted channel without member ids is empty",
      { name: "design", memberCount: null, memberSourceIds: [] },
      skippedAs("empty"),
    ],
    [
      "a feed name does not skip a channel whose member ids are unknown",
      { name: "payments-alerts", memberCount: 40, memberSourceIds: [] },
      placedAs("graph"),
    ],
    [
      "an inactive channel whose member ids are unknown is inactive",
      { name: "design", memberCount: 40, memberSourceIds: [], activeDaysInWindow: 0 },
      skippedAs("inactive"),
    ],
    [
      "a bot feed beats inactive",
      { name: "payments-deploys", memberSourceIds: ["U1"], activeDaysInWindow: 0 },
      skippedAs("botFeed"),
    ],
    [
      "a feed name several people are in leaves an inactive channel inactive",
      { name: "payments-deploys", activeDaysInWindow: 0 },
      skippedAs("inactive"),
    ],
    [
      "authorship by two people beats a feed name one person is in",
      {
        name: "payments-alerts",
        memberSourceIds: ["U1"],
        sampledMessageCount: 10,
        botMessageCount: 8,
        humanAuthorCount: 2,
      },
      placedAs("graph"),
    ],
    [
      "an integration channel with its app and one person is a bot feed",
      { name: "github-payments", memberSourceIds: ["U1", "B1"] },
      skippedAs("botFeed"),
    ],
    [
      "an integration channel with its app among people joins the graph",
      { name: "github-payments", memberSourceIds: ["U1", "U2", "B1"] },
      placedAs("graph"),
    ],
    [
      "a feed word with an app and one person is a bot feed",
      { name: "deploys", memberSourceIds: ["U1", "B1"] },
      skippedAs("botFeed"),
    ],
    [
      "a deactivated app does not make a bot feed",
      { name: "deploys", memberSourceIds: ["U1", "B2"] },
      placedAs("graph"),
    ],
    [
      "an inactive channel is skipped",
      { name: "payments", activeDaysInWindow: 0 },
      skippedAs("inactive"),
    ],
    ["an active channel joins the graph", { name: "payments" }, placedAs("graph")],
    [
      "a live ephemeral bot feed one person is in is still a bot feed",
      { name: "incident-db-alerts", memberSourceIds: ["U1"] },
      skippedAs("botFeed"),
    ],
    [
      "a live ephemeral channel with a feed name several people are in joins the graph",
      { name: "incident-db-alerts" },
      placedAs("graph"),
    ],
  ])("%s", (_, fields, expected) => {
    expect(placement(only({ sourceChannelId: "C1", ...fields }))).toEqual(expected);
  });
});

describe("buildFeatures properties", () => {
  const peopleArbitrary = FastCheck.uniqueArray(
    FastCheck.record({
      sourceUserId: FastCheck.constantFrom("U1", "U2", "U3", "U4", "U5", "U6"),
      isBot: FastCheck.boolean(),
      isDeleted: FastCheck.boolean(),
    }),
    { selector: (value) => value.sourceUserId, maxLength: 6 },
  );

  const countArbitrary = (max: number) => FastCheck.option(FastCheck.nat(max), { nil: null });

  const channelArbitrary = FastCheck.uniqueArray(
    FastCheck.record({
      sourceChannelId: FastCheck.stringMatching(/^C[0-9A-F]{1,3}$/),
      name: FastCheck.oneof(
        FastCheck.stringMatching(/^[a-z]{1,6}([-_][a-z]{1,4})?$/),
        FastCheck.stringMatching(/^(incident|inc|sev1|rfc|proj)-[a-z]{1,4}$/),
        FastCheck.stringMatching(/^(alerts|bot|feed)-[a-z]{1,4}$/),
        FastCheck.stringMatching(/^[a-z]{1,4}-(alerts|ci|deploys|logs)$/),
        FastCheck.constantFrom("github", "sentry", "product-updates", "incidents"),
      ),
      topic: FastCheck.constantFrom("", "Payments chat", "Automated posts"),
      purpose: FastCheck.constantFrom("", "Ship it", "Alerts from Sentry"),
      memberCount: countArbitrary(20),
      activeDaysInWindow: countArbitrary(5),
      recentMessageCount: countArbitrary(5),
      isArchived: FastCheck.boolean(),
      isPrivate: FastCheck.boolean(),
      isGeneral: FastCheck.boolean(),
      memberSourceIds: FastCheck.uniqueArray(
        FastCheck.constantFrom("U1", "U2", "U3", "U4", "U5", "U6", "EXT1", "EXT2"),
        { maxLength: 8 },
      ),
      sourceCreatedAtMs: FastCheck.constant(null),
      newestMessageAtMs: FastCheck.option(FastCheck.integer({ min: NOW - 40 * DAY_MS, max: NOW }), {
        nil: null,
      }),
      sampledMessageCount: countArbitrary(40),
      botMessageCount: countArbitrary(40),
      humanAuthorCount: countArbitrary(4),
      botNames: FastCheck.constant([]),
      activityCoveredSinceMs: FastCheck.option(
        FastCheck.integer({ min: WINDOW_START - 30 * DAY_MS, max: NOW }),
        { nil: null },
      ),
      membersUnknown: FastCheck.boolean(),
      kind: FastCheck.constant("text" as const),
      categoryName: FastCheck.constant(null),
    }),
    { selector: (value) => value.sourceChannelId, maxLength: 40 },
  );

  it.prop(
    "gives every channel one role, with a skip reason exactly when skipped",
    [channelArbitrary, peopleArbitrary],
    ([channels, people]) => {
      const set = build(channels, people);
      const ids = set.features.map((feature) => feature.channel.sourceChannelId);

      expect(set.features).toHaveLength(channels.length);
      expect(Array.every(set.features, (feature, index) => feature.index === index)).toBe(true);
      expect(ids).toEqual(Array.sort(ids, Order.string));
      expect(
        Array.every(set.features, (feature) =>
          ["general", "graph", "fold", "skip"].includes(feature.role),
        ),
      ).toBe(true);
      expect(
        Array.every(
          set.features,
          (feature) => Option.isSome(feature.skipReason) === (feature.role === "skip"),
        ),
      ).toBe(true);
      expect(
        Option.match(set.general, {
          onNone: () => Array.every(set.features, (feature) => !feature.channel.isGeneral),
          onSome: (index) => set.features[index]?.channel.isGeneral === true,
        }),
      ).toBe(true);
    },
  );

  it.prop(
    "never calls a channel whose membership is unknown empty",
    [channelArbitrary, peopleArbitrary],
    ([channels, people]) => {
      const unknownMembership = Array.filter(build(channels, people).features, membershipUnknown);

      expect(
        Array.every(unknownMembership, (feature) => !Option.contains(feature.skipReason, "empty")),
      ).toBe(true);
    },
  );

  it.prop(
    "never skips a channel whose activity is unknown as inactive",
    [channelArbitrary, peopleArbitrary],
    ([channels, people]) => {
      expect(
        Array.every(
          build(channels, people).features,
          (feature) =>
            feature.activitySignal === "inactive" ||
            !Option.contains(feature.skipReason, "inactive"),
        ),
      ).toBe(true);
    },
  );

  it.prop(
    "skips a channel as a bot feed only on authorship, outnumbering apps or a single person",
    [channelArbitrary, peopleArbitrary],
    ([channels, people]) => {
      const apps = pipe(
        Array.filter(people, (entry) => entry.isBot && !entry.isDeleted),
        Array.map((entry) => entry.sourceUserId),
        HashSet.fromIterable,
      );
      const appMembers = (feature: ChannelFeatures) =>
        Array.filter(feature.channel.memberSourceIds, (sourceUserId) =>
          HashSet.has(apps, sourceUserId),
        ).length;
      const botFeeds = Array.filter(build(channels, people).features, (feature) =>
        Option.contains(feature.skipReason, "botFeed"),
      );

      expect(
        Array.every(
          botFeeds,
          (feature) =>
            provenBotFeed(feature.channel) ||
            (!membershipUnknown(feature) &&
              (feature.humanMembers.length <= 1 ||
                appMembers(feature) > feature.humanMembers.length)),
        ),
      ).toBe(true);
    },
  );

  it.prop(
    "places every channel the same whatever its Discord kind or category",
    [
      channelArbitrary,
      peopleArbitrary,
      FastCheck.array(FastCheck.constantFrom(...DISCORD_KINDS), { minLength: 1 }),
      FastCheck.array(
        FastCheck.option(FastCheck.constantFrom("Engineering", "Voice Channels", "📢 Info"), {
          nil: null,
        }),
        { minLength: 1 },
      ),
    ],
    ([channels, people, kinds, categories]) => {
      const discord = Array.map(channels, (entry, index) => ({
        ...entry,
        kind: kinds[index % kinds.length],
        categoryName: categories[index % categories.length],
      }));
      const placements = (set: FeatureSet) => Array.map(set.features, placement);

      expect(placements(build(discord, people))).toEqual(placements(build(channels, people)));
    },
  );
});

describe("buildFeatures with Discord channel kinds", () => {
  it.each(DISCORD_KINDS)("places a %s channel with recent messages in the graph", (kind) => {
    expect(
      placement(
        only({
          sourceChannelId: "C1",
          name: "lounge",
          kind,
          categoryName: "Engineering",
          activeDaysInWindow: null,
          recentMessageCount: 12,
        }),
      ),
    ).toEqual(placedAs("graph"));
  });

  it.each(["voice", "stage"] as const)(
    "skips a %s channel nobody wrote in over the window as inactive",
    (kind) => {
      expect(
        placement(
          only({
            sourceChannelId: "C1",
            name: "lounge",
            kind,
            activeDaysInWindow: null,
            recentMessageCount: 0,
            activityCoveredSinceMs: WINDOW_START,
          }),
        ),
      ).toEqual(skippedAs("inactive"));
    },
  );
});
