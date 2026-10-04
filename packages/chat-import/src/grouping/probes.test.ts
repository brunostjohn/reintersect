import type { NormalizedProposal } from "#proposal/types";
import type { ActivitySignal, ChannelFeatures, ChannelRole } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { BOT_FEED_MIN_SAMPLED_MESSAGES, PROBE_BUDGET } from "./constants.ts";
import { selectProbes } from "./probes.ts";
import { tokenizeChannelName } from "./tokens.ts";

interface FeatureFields {
  readonly name: string;
  readonly activitySignal?: ActivitySignal;
  readonly purpose?: string;
  readonly humans?: ReadonlyArray<string>;
  readonly sampledMessageCount?: number;
  readonly botMessageCount?: number;
  readonly activeDaysInWindow?: number;
  readonly isArchived?: boolean;
  readonly role?: ChannelRole;
}

const feature = (index: number, fields: FeatureFields): ChannelFeatures => {
  const humans = fields.humans ?? [];

  return {
    index,
    channel: {
      sourceChannelId: `C${index}`,
      name: fields.name,
      topic: "",
      purpose: fields.purpose ?? "",
      memberCount: humans.length,
      activeDaysInWindow: fields.activeDaysInWindow ?? null,
      isArchived: fields.isArchived ?? false,
      isPrivate: false,
      isGeneral: false,
      memberSourceIds: humans,
      sourceCreatedAtMs: null,
      newestMessageAtMs: null,
      recentMessageCount: null,
      sampledMessageCount: fields.sampledMessageCount ?? null,
      botMessageCount: fields.botMessageCount ?? fields.sampledMessageCount ?? null,
      humanAuthorCount: null,
      botNames: [],
      activityCoveredSinceMs: null,
      membersUnknown: false,
      kind: "text",
      categoryName: null,
    },
    ...tokenizeChannelName(fields.name),
    humanMembers: humans,
    role: fields.role ?? "graph",
    skipReason: Option.none(),
    ephemeralToken: Option.none(),
    live: false,
    activitySignal: fields.activitySignal ?? "unknown",
  };
};

const group = (name: string, channelIds: Array.NonEmptyReadonlyArray<string>) => ({
  name,
  emoji: "🚀",
  channelIds,
  reason: "",
  isGeneral: false,
});

const proposalOf = (fields: Partial<NormalizedProposal>): NormalizedProposal => ({
  groups: [],
  folds: [],
  skipped: [],
  ...fields,
});

describe("selectProbes", () => {
  it("checks feed-like channels before every placement tier", () => {
    const features = [
      feature(0, { name: "platform" }),
      feature(1, { name: "payments" }),
      feature(2, { name: "payments-standup" }),
      feature(3, { name: "payments-deploys" }),
      feature(4, { name: "inc-sentry-errors" }),
      feature(5, { name: "alerts-prod" }),
      feature(6, { name: "payments-builds", activitySignal: "active" }),
      feature(7, { name: "billing", purpose: "Posts from Stripe" }),
    ];

    expect(
      selectProbes({
        features,
        proposal: proposalOf({
          groups: [group("Platform", ["C0"]), group("Payments", ["C1", "C2", "C3", "C6", "C7"])],
          folds: [{ channelId: "C4", groupIndex: 1, reason: "" }],
          skipped: [{ channelId: "C5", reason: "botFeed" }],
        }),
      }),
    ).toEqual(["C5", "C7", "C4", "C6", "C3", "C0", "C1", "C2"]);
  });

  it("checks a channel left out as a feed until authorship evidence backs or clears it", () => {
    const features = [
      feature(0, { name: "platform" }),
      feature(1, { name: "alerts-unreached" }),
      feature(2, {
        name: "alerts-thin",
        activitySignal: "active",
        sampledMessageCount: BOT_FEED_MIN_SAMPLED_MESSAGES - 1,
      }),
      feature(3, {
        name: "alerts-proven",
        activitySignal: "active",
        sampledMessageCount: BOT_FEED_MIN_SAMPLED_MESSAGES,
      }),
      feature(4, { name: "alerts-silent", activitySignal: "inactive", sampledMessageCount: 0 }),
      feature(5, {
        name: "alerts-exported",
        activitySignal: "active",
        sampledMessageCount: 2,
        activeDaysInWindow: 1,
      }),
      feature(6, { name: "alerts-nobody" }),
      feature(7, { name: "alerts-quiet", activitySignal: "inactive" }),
    ];

    expect(
      selectProbes({
        features,
        proposal: proposalOf({
          groups: [group("Platform", ["C0"])],
          skipped: [
            { channelId: "C1", reason: "botFeed" },
            { channelId: "C2", reason: "botFeed" },
            { channelId: "C3", reason: "botFeed" },
            { channelId: "C4", reason: "botFeed" },
            { channelId: "C5", reason: "botFeed" },
            { channelId: "C6", reason: "empty" },
            { channelId: "C7", reason: "inactive" },
          ],
        }),
      }),
    ).toEqual(["C2", "C1", "C0"]);
  });

  it("checks a placed channel that may be a feed until enough of its messages are sampled", () => {
    const thin = BOT_FEED_MIN_SAMPLED_MESSAGES - 1;
    const features = [
      feature(0, {
        name: "platform",
        activitySignal: "active",
        sampledMessageCount: 2,
        botMessageCount: 0,
      }),
      feature(1, { name: "deploys", activitySignal: "active", sampledMessageCount: thin }),
      feature(2, {
        name: "releases",
        activitySignal: "active",
        sampledMessageCount: 3,
        botMessageCount: 3,
      }),
      feature(3, {
        name: "roadmap",
        activitySignal: "active",
        sampledMessageCount: 3,
        botMessageCount: 2,
      }),
      feature(4, {
        name: "builds",
        activitySignal: "active",
        sampledMessageCount: BOT_FEED_MIN_SAMPLED_MESSAGES,
      }),
      feature(5, {
        name: "sentry-errors",
        activitySignal: "active",
        sampledMessageCount: 2,
        activeDaysInWindow: 3,
      }),
      feature(6, { name: "alerts", activitySignal: "active", role: "general" }),
      feature(7, { name: "inc-deploys", activitySignal: "active", isArchived: true }),
      feature(8, { name: "inc-alerts", activitySignal: "active", sampledMessageCount: 1 }),
    ];

    expect(
      selectProbes({
        features,
        proposal: proposalOf({
          groups: [
            { ...group("General", ["C6"]), isGeneral: true },
            group("Platform", ["C0", "C1", "C2", "C3", "C4", "C5"]),
          ],
          folds: [
            { channelId: "C7", groupIndex: 1, reason: "" },
            { channelId: "C8", groupIndex: 1, reason: "" },
          ],
        }),
      }),
    ).toEqual(["C1", "C8", "C2"]);
  });

  it("orders feed-like channels by people, then name", () => {
    const features = [
      feature(0, { name: "status-b", humans: ["U1"] }),
      feature(1, { name: "status-a", humans: ["U1"] }),
      feature(2, { name: "deploys", humans: ["U1", "U2"] }),
      feature(3, { name: "github" }),
    ];

    expect(
      selectProbes({
        features,
        proposal: proposalOf({ groups: [group("Engineering", ["C0", "C1", "C2", "C3"])] }),
      }),
    ).toEqual(["C3", "C1", "C0", "C2"]);
  });

  it("spends the probe budget on feed-like channels first", () => {
    const feed = feature(PROBE_BUDGET, { name: "zz-deploys" });
    const features = Array.append(
      Array.makeBy(PROBE_BUDGET, (index) => feature(index, { name: `team-${index}` })),
      feed,
    );

    const probes = selectProbes({
      features,
      proposal: proposalOf({
        groups: [
          group(
            "Engineering",
            Array.map(features, ({ channel }) => channel.sourceChannelId),
          ),
        ],
      }),
    });

    expect(probes).toHaveLength(PROBE_BUDGET);
    expect(Array.head(probes)).toEqual(Option.some(`C${PROBE_BUDGET}`));
  });
});
