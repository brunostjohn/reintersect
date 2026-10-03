import type { ChannelFeatures, FeatureSet, GroupingChannel, GroupingPerson } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, FastCheck, HashSet, Option, Order, pipe } from "effect";
import { provenBotFeed } from "./botFeeds.ts";
import { buildFeatures } from "./features.ts";

const DAY_MS = 86_400_000;

const NOW = Date.UTC(2026, 9, 1);

const person = (slackUserId: string, fields: Partial<GroupingPerson> = {}): GroupingPerson => ({
  slackUserId,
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
  fields: Partial<GroupingChannel> & Pick<GroupingChannel, "slackChannelId" | "name">,
): GroupingChannel => ({
  topic: "",
  purpose: "",
  memberCount: 3,
  activeDaysInWindow: 3,
  recentMessageCount: null,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSlackIds: ["U1", "U2", "U3"],
  slackCreatedAtMs: null,
  newestMessageAtMs: NOW,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSinceMs: null,
  membersUnknown: false,
  ...fields,
});

const WINDOW_DAYS = 90;

const WINDOW_START = NOW - WINDOW_DAYS * DAY_MS;

const build = (
  channels: ReadonlyArray<GroupingChannel>,
  people: ReadonlyArray<GroupingPerson> = PEOPLE,
) => buildFeatures({ channels, people, nowMs: NOW, windowDays: WINDOW_DAYS });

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
  (Array.isEmptyReadonlyArray(feature.channel.memberSlackIds) &&
    (feature.channel.memberCount ?? 0) > 0);

const roleOf = (set: FeatureSet, slackChannelId: string) =>
  Option.map(
    Array.findFirst(set.features, (feature) => feature.channel.slackChannelId === slackChannelId),
    placement,
  );

describe("buildFeatures ordering", () => {
  it("sorts channels by slackChannelId and indexes them by position", () => {
    const set = build([
      channel({ slackChannelId: "C3", name: "web" }),
      channel({ slackChannelId: "C1", name: "payments" }),
      channel({ slackChannelId: "C2", name: "general", isGeneral: true }),
    ]);

    expect(set.features.map((feature) => feature.channel.slackChannelId)).toEqual([
      "C1",
      "C2",
      "C3",
    ]);
    expect(set.features.map((feature) => feature.index)).toEqual([0, 1, 2]);
    expect(set.general).toEqual(Option.some(1));
  });

  it("reports no general channel when none is flagged", () => {
    expect(build([channel({ slackChannelId: "C1", name: "payments" })]).general).toEqual(
      Option.none(),
    );
  });

  it("counts people who are neither bots nor deactivated", () => {
    expect(build([]).humanPeopleCount).toBe(3);
  });

  it("tokenizes the channel name", () => {
    const feature = only({ slackChannelId: "C1", name: "team-be-payments" });

    expect(feature.prefix).toEqual(Option.some("team"));
    expect(feature.tokens).toEqual(["backend", "payments"]);
  });
});

describe("buildFeatures membership", () => {
  it("keeps only known human members and excludes external Slack Connect ids", () => {
    const feature = only({
      slackChannelId: "C1",
      name: "payments",
      memberSlackIds: ["U1", "B1", "D1", "EXT1", "U2"],
    });

    expect(feature.humanMembers).toEqual(["U1", "U2"]);
  });

  it("keeps a counted channel whose member ids are unknown in the graph without members", () => {
    const feature = only({
      slackChannelId: "C1",
      name: "design",
      memberCount: 40,
      memberSlackIds: [],
      activeDaysInWindow: null,
    });

    expect(feature.humanMembers).toEqual([]);
    expect(feature.activitySignal).toBe("unknown");
    expect(placement(feature)).toEqual(placedAs("graph"));
  });

  it.each([
    ["a failed member fetch", { membersUnknown: true, memberCount: 0, memberSlackIds: [] }],
    [
      "a failed member fetch with no count",
      { membersUnknown: true, memberCount: null, memberSlackIds: [] },
    ],
    ["a counted channel without member ids", { memberCount: 12, memberSlackIds: [] }],
  ])("never calls %s empty", (_, fields) => {
    expect(placement(only({ slackChannelId: "C1", name: "design", ...fields }))).toEqual(
      placedAs("graph"),
    );
  });
});

describe("buildFeatures activity", () => {
  it("skips an exported channel with no active days in the window as inactive", () => {
    const feature = only({ slackChannelId: "C1", name: "payments", activeDaysInWindow: 0 });

    expect(feature.activitySignal).toBe("inactive");
    expect(placement(feature)).toEqual(skippedAs("inactive"));
  });

  it("places an OAuth channel with no messages when search covered only part of the window", () => {
    const feature = only({
      slackChannelId: "C1",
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
      slackChannelId: "C1",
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
  ])("places %s when activity is unknown", (_, topic, purpose, memberSlackIds) => {
    const feature = only({
      slackChannelId: "C1",
      name: "payments",
      topic,
      purpose,
      activeDaysInWindow: null,
      memberSlackIds,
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
          slackChannelId: "C1",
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
          slackChannelId: "C1",
          name: "incidents",
          purpose: "Alerts from PagerDuty",
          memberSlackIds: ["U1", "U2", "U3", "B1"],
          sampledMessageCount: 30,
          botMessageCount: 20,
          humanAuthorCount: 3,
        }),
      ),
    ).toEqual(placedAs("graph"));
  });

  it("places product updates without evidence or an app member", () => {
    expect(
      placement(only({ slackChannelId: "C1", name: "product-updates", memberSlackIds: ["U1"] })),
    ).toEqual(placedAs("graph"));
  });

  it("skips sentry with one person and a purpose naming the app", () => {
    expect(
      placement(
        only({
          slackChannelId: "C1",
          name: "sentry",
          purpose: "Alerts from Sentry",
          memberSlackIds: ["U1"],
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
  ])("%s without authorship evidence", (_, memberSlackIds, expected) => {
    expect(
      placement(only({ slackChannelId: "C1", name: "payments-alerts", memberSlackIds })),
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
            slackChannelId: "C1",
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
  ])("%s", (_, memberSlackIds, expected) => {
    expect(placement(only({ slackChannelId: "C1", name: "payments", memberSlackIds }))).toEqual(
      expected,
    );
  });
});

describe("buildFeatures liveness and folds", () => {
  const stale = NOW - 30 * DAY_MS;

  it("measures liveness against the newest exported message instead of the clock", () => {
    const set = buildFeatures({
      channels: [
        channel({ slackChannelId: "C1", name: "incident-db", newestMessageAtMs: stale }),
        channel({ slackChannelId: "C2", name: "incident-api", newestMessageAtMs: NOW }),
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
      slackChannelId: "C1",
      name: "incident-db-alerts",
      isArchived: true,
      memberCount: 0,
      memberSlackIds: [],
    });

    expect(feature.live).toBe(false);
    expect(placement(feature)).toEqual(placedAs("fold"));
  });

  it("folds ephemeral channels that never posted", () => {
    expect(
      placement(only({ slackChannelId: "C1", name: "rfc-042", newestMessageAtMs: null })),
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
        memberSlackIds: [],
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
        memberSlackIds: [],
        activeDaysInWindow: 0,
      },
      skippedAs("archived"),
    ],
    [
      "a channel with no members is empty",
      { name: "payments-alerts", memberCount: 0, memberSlackIds: [], activeDaysInWindow: 0 },
      skippedAs("empty"),
    ],
    [
      "members who are all bots, deactivated or external are empty",
      { name: "payments-alerts", memberSlackIds: ["B1", "D1", "EXT1"], activeDaysInWindow: 0 },
      skippedAs("empty"),
    ],
    [
      "a counted channel whose member ids are unknown is not empty",
      { name: "design", memberCount: 40, memberSlackIds: [] },
      placedAs("graph"),
    ],
    [
      "an uncounted channel without member ids is empty",
      { name: "design", memberCount: null, memberSlackIds: [] },
      skippedAs("empty"),
    ],
    [
      "a feed name does not skip a channel whose member ids are unknown",
      { name: "payments-alerts", memberCount: 40, memberSlackIds: [] },
      placedAs("graph"),
    ],
    [
      "an inactive channel whose member ids are unknown is inactive",
      { name: "design", memberCount: 40, memberSlackIds: [], activeDaysInWindow: 0 },
      skippedAs("inactive"),
    ],
    [
      "a bot feed beats inactive",
      { name: "payments-deploys", memberSlackIds: ["U1"], activeDaysInWindow: 0 },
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
        memberSlackIds: ["U1"],
        sampledMessageCount: 10,
        botMessageCount: 8,
        humanAuthorCount: 2,
      },
      placedAs("graph"),
    ],
    [
      "an integration channel with its app and one person is a bot feed",
      { name: "github-payments", memberSlackIds: ["U1", "B1"] },
      skippedAs("botFeed"),
    ],
    [
      "an integration channel with its app among people joins the graph",
      { name: "github-payments", memberSlackIds: ["U1", "U2", "B1"] },
      placedAs("graph"),
    ],
    [
      "a feed word with an app and one person is a bot feed",
      { name: "deploys", memberSlackIds: ["U1", "B1"] },
      skippedAs("botFeed"),
    ],
    [
      "a deactivated app does not make a bot feed",
      { name: "deploys", memberSlackIds: ["U1", "B2"] },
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
      { name: "incident-db-alerts", memberSlackIds: ["U1"] },
      skippedAs("botFeed"),
    ],
    [
      "a live ephemeral channel with a feed name several people are in joins the graph",
      { name: "incident-db-alerts" },
      placedAs("graph"),
    ],
  ])("%s", (_, fields, expected) => {
    expect(placement(only({ slackChannelId: "C1", ...fields }))).toEqual(expected);
  });
});

describe("buildFeatures properties", () => {
  const peopleArbitrary = FastCheck.uniqueArray(
    FastCheck.record({
      slackUserId: FastCheck.constantFrom("U1", "U2", "U3", "U4", "U5", "U6"),
      isBot: FastCheck.boolean(),
      isDeleted: FastCheck.boolean(),
    }),
    { selector: (value) => value.slackUserId, maxLength: 6 },
  );

  const countArbitrary = (max: number) => FastCheck.option(FastCheck.nat(max), { nil: null });

  const channelArbitrary = FastCheck.uniqueArray(
    FastCheck.record({
      slackChannelId: FastCheck.stringMatching(/^C[0-9A-F]{1,3}$/),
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
      memberSlackIds: FastCheck.uniqueArray(
        FastCheck.constantFrom("U1", "U2", "U3", "U4", "U5", "U6", "EXT1", "EXT2"),
        { maxLength: 8 },
      ),
      slackCreatedAtMs: FastCheck.constant(null),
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
    }),
    { selector: (value) => value.slackChannelId, maxLength: 40 },
  );

  it.prop(
    "gives every channel one role, with a skip reason exactly when skipped",
    [channelArbitrary, peopleArbitrary],
    ([channels, people]) => {
      const set = build(channels, people);
      const ids = set.features.map((feature) => feature.channel.slackChannelId);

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
        Array.map((entry) => entry.slackUserId),
        HashSet.fromIterable,
      );
      const appMembers = (feature: ChannelFeatures) =>
        Array.filter(feature.channel.memberSlackIds, (slackUserId) =>
          HashSet.has(apps, slackUserId),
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
});
