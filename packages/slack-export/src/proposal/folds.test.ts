import type { SlackCircleProposal } from "./schema.ts";
import type { ProposalChannel } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { ephemeralHint, prepareProposalInput } from "./deterministic.ts";
import { normalizeProposal } from "./normalize.ts";

const channel = (
  fields: Partial<ProposalChannel> & Pick<ProposalChannel, "slackChannelId" | "name">,
): ProposalChannel => ({
  topic: "",
  purpose: "",
  memberCount: 5,
  activeDaysInWindow: 3,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSlackIds: [],
  slackCreatedAtMs: null,
  newestMessageAtMs: null,
  ...fields,
});

const proposal = (fields: Partial<SlackCircleProposal>): SlackCircleProposal => ({
  groups: [],
  folds: [],
  skipped: [],
  ...fields,
});

const GENERAL = channel({ slackChannelId: "G", name: "general", isGeneral: true });

const PAYMENTS = channel({ slackChannelId: "P", name: "payments", memberSlackIds: ["U1", "U2"] });

const WEB = channel({ slackChannelId: "W", name: "web", memberSlackIds: ["U3", "U4", "U5"] });

describe("ephemeralHint", () => {
  it.each([
    ["incident-2026-03-12-payments", "incident"],
    ["INC_api", "incident"],
    ["sev1-db", "sev1"],
    ["sev-db", "sev"],
    ["outage-eu", "outage"],
    ["war-room-launch", "war-room"],
    ["warroom_x", "warroom"],
    ["postmortem-api", "postmortem"],
    ["launch-v2", "launch"],
    ["proj-atlas", "proj"],
    ["project_atlas", "project"],
    ["rfc-042", "rfc"],
  ])("reads %s as %s", (name, token) => {
    expect(ephemeralHint({ name })).toEqual(Option.some(token));
  });

  it.each(["incidents", "old-project", "launchpad", "rfcs-q3", "eng-incident-x", "sev"])(
    "does not hint %s",
    (name) => {
      expect(ephemeralHint({ name })).toEqual(Option.none());
    },
  );
});

describe("prepareProposalInput fold hints", () => {
  it("keeps archived ephemeral channels as candidates and hints them", () => {
    const input = prepareProposalInput([
      GENERAL,
      channel({
        slackChannelId: "I",
        name: "incident-2025-01-02-db",
        isArchived: true,
        activeDaysInWindow: 0,
      }),
      channel({ slackChannelId: "O", name: "old-project", isArchived: true }),
      channel({ slackChannelId: "L", name: "launch-v2" }),
    ]);

    expect(input.skipped).toEqual([{ channelId: "O", reason: "archived" }]);
    expect(input.candidates.map((candidate) => candidate.slackChannelId)).toEqual(["I", "L"]);
    expect(input.foldHints).toEqual([
      { channelId: "I", token: "incident" },
      { channelId: "L", token: "launch" },
    ]);
  });
});

describe("normalizeProposal folds", () => {
  const groups: SlackCircleProposal["groups"] = [
    { name: "Payments", emoji: "💳", channelIds: ["P"], reason: "Money" },
    { name: "Web", emoji: "🌐", channelIds: ["W"], reason: "Site" },
  ];

  it("drops unknown and general fold ids", () => {
    const normalized = normalizeProposal({
      proposal: proposal({
        groups,
        folds: [
          { channelId: "NOPE", into: "Payments", reason: "x" },
          { channelId: "G", into: "Payments", reason: "x" },
        ],
      }),
      channels: [GENERAL, PAYMENTS, WEB],
    });

    expect(normalized.folds).toEqual([]);
    expect(normalized.groups[0]).toMatchObject({ isGeneral: true, channelIds: ["G"] });
  });

  it("lets a fold win over group membership and drops a group it empties", () => {
    const normalized = normalizeProposal({
      proposal: proposal({
        groups: [
          ...groups,
          { name: "Launches", emoji: "🚀", channelIds: ["L"], reason: "Launch" },
          { name: "Web and launch", emoji: "🚀", channelIds: ["X", "L2"], reason: "Mixed" },
        ],
        folds: [
          { channelId: "L", into: "web", reason: "The launch-v2 launch was a web launch" },
          { channelId: "X", into: "Payments", reason: "Checkout" },
        ],
      }),
      channels: [
        GENERAL,
        PAYMENTS,
        WEB,
        channel({ slackChannelId: "L", name: "launch-v2" }),
        channel({ slackChannelId: "X", name: "checkout-rewrite" }),
        channel({ slackChannelId: "L2", name: "landing" }),
      ],
    });

    expect(normalized.groups.map((group) => group.name)).toEqual([
      "General",
      "Payments",
      "Web",
      "Web and launch",
    ]);
    expect(normalized.groups[3]?.channelIds).toEqual(["L2"]);
    expect(normalized.folds).toEqual([
      { channelId: "L", groupIndex: 2, reason: "The #launch-v2 launch was a #web launch" },
      { channelId: "X", groupIndex: 1, reason: "Checkout" },
    ]);
  });

  it("matches General by name and falls back to member overlap, then General", () => {
    const channels = [
      GENERAL,
      PAYMENTS,
      WEB,
      channel({ slackChannelId: "A", name: "incident-a", memberSlackIds: ["U9"] }),
      channel({ slackChannelId: "B", name: "incident-b", memberSlackIds: ["U1", "U3", "U4"] }),
      channel({ slackChannelId: "C", name: "incident-c", memberSlackIds: ["U1", "U3"] }),
      channel({ slackChannelId: "D", name: "incident-d", memberSlackIds: ["U8"] }),
    ];

    const normalized = normalizeProposal({
      proposal: proposal({
        groups,
        folds: [
          { channelId: "A", into: "GENERAL", reason: "" },
          { channelId: "B", into: "Nowhere", reason: "" },
          { channelId: "C", into: "#nowhere", reason: "" },
          { channelId: "D", into: "Nowhere", reason: "" },
        ],
      }),
      channels,
    });

    expect(normalized.folds).toEqual([
      { channelId: "A", groupIndex: 0, reason: "" },
      { channelId: "B", groupIndex: 2, reason: "" },
      { channelId: "C", groupIndex: 1, reason: "" },
      { channelId: "D", groupIndex: 0, reason: "" },
    ]);
  });

  it("puts an unresolvable fold back on the unassigned rule when there is no General", () => {
    const normalized = normalizeProposal({
      proposal: proposal({ folds: [{ channelId: "I", into: "Ops", reason: "" }] }),
      channels: [channel({ slackChannelId: "I", name: "incident-db" })],
    });

    expect(normalized.folds).toEqual([]);
    expect(normalized.groups).toEqual([
      { name: "Incident db", emoji: "💬", channelIds: ["I"], reason: "", isGeneral: false },
    ]);
  });

  it("folds hinted channels the model left unassigned and respects its skips", () => {
    const normalized = normalizeProposal({
      proposal: proposal({
        groups,
        skipped: [{ channelId: "S", reason: "botFeed" }],
      }),
      channels: [
        GENERAL,
        PAYMENTS,
        WEB,
        channel({
          slackChannelId: "I",
          name: "incident-2025-payments",
          isArchived: true,
          activeDaysInWindow: 0,
          memberSlackIds: ["U2"],
        }),
        channel({ slackChannelId: "S", name: "sev1-alerts" }),
        channel({ slackChannelId: "O", name: "old-project", isArchived: true }),
      ],
    });

    expect(normalized.folds).toEqual([{ channelId: "I", groupIndex: 1, reason: "" }]);
    expect(normalized.skipped).toEqual([
      { channelId: "O", reason: "archived" },
      { channelId: "S", reason: "botFeed" },
    ]);
  });

  it("keeps an archived channel without a hint skipped even when the model folds it", () => {
    const normalized = normalizeProposal({
      proposal: proposal({ folds: [{ channelId: "O", into: "General", reason: "" }] }),
      channels: [GENERAL, channel({ slackChannelId: "O", name: "old-project", isArchived: true })],
    });

    expect(normalized.folds).toEqual([]);
    expect(normalized.skipped).toEqual([{ channelId: "O", reason: "archived" }]);
  });

  describe("liveness", () => {
    const DAY_MS = 86_400_000;
    const NEWEST_MS = Date.parse("2026-09-20T00:00:00Z");
    const busy = channel({ slackChannelId: "N", name: "busy", newestMessageAtMs: NEWEST_MS });

    it("never folds a live hinted channel and folds an archived one", () => {
      const normalized = normalizeProposal({
        proposal: proposal({
          groups: [
            ...groups,
            { name: "Launches", emoji: "🚀", channelIds: ["L"], reason: "Launch" },
          ],
          folds: [
            { channelId: "L", into: "Web", reason: "" },
            { channelId: "M", into: "Web", reason: "" },
          ],
        }),
        channels: [
          GENERAL,
          PAYMENTS,
          WEB,
          busy,
          channel({
            slackChannelId: "L",
            name: "launch-v2",
            newestMessageAtMs: NEWEST_MS - DAY_MS,
          }),
          channel({ slackChannelId: "M", name: "proj-mars", newestMessageAtMs: NEWEST_MS }),
          channel({ slackChannelId: "Q", name: "proj-quiet", newestMessageAtMs: NEWEST_MS }),
          channel({
            slackChannelId: "A",
            name: "incident-archived",
            isArchived: true,
            newestMessageAtMs: NEWEST_MS,
          }),
          channel({
            slackChannelId: "O",
            name: "outage-old",
            newestMessageAtMs: NEWEST_MS - 30 * DAY_MS,
          }),
        ],
      });

      expect(normalized.folds.map((fold) => fold.channelId)).toEqual(["A", "O"]);
      expect(normalized.groups.map((group) => [group.name, group.channelIds])).toEqual([
        ["General", ["G"]],
        ["Payments", ["P"]],
        ["Web", ["W"]],
        ["Launches", ["L"]],
        ["Busy", ["N"]],
        ["Proj mars", ["M"]],
        ["Proj quiet", ["Q"]],
      ]);
    });

    it("treats every channel as quiet when no newest message is known", () => {
      const normalized = normalizeProposal({
        proposal: proposal({ folds: [{ channelId: "M", into: "General", reason: "" }] }),
        channels: [
          GENERAL,
          channel({ slackChannelId: "M", name: "proj-mars" }),
          channel({ slackChannelId: "L", name: "launch-v2" }),
        ],
      });

      expect(normalized.folds.map((fold) => fold.channelId)).toEqual(["M", "L"]);
    });
  });
});
