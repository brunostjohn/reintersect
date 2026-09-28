import type { NamedSlackEvalFixture, SlackEvalChannel } from "#evals/slack/types";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { scoreSlackProposal, scoreSlackRun } from "#evals/slack/score";

const channel = (
  slackChannelId: string,
  name: string,
  overrides: Partial<SlackEvalChannel> = {},
): SlackEvalChannel => ({
  slackChannelId,
  name,
  topic: "",
  purpose: "",
  memberCount: 10,
  memberSlackIds: [],
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  createdAt: null,
  ...overrides,
});

const named: NamedSlackEvalFixture = {
  name: "tiny",
  fixture: {
    workspaceName: "Tiny",
    description: "",
    channels: [
      channel("C1", "general", { isGeneral: true }),
      channel("C2", "incident-api"),
      channel("C3", "incident-db", { isArchived: true }),
      channel("C4", "design"),
      channel("C5", "old-marketing", { isArchived: true }),
      channel("C6", "eng"),
      channel("C7", "launch-v2"),
      channel("C8", "proj-atlas", { memberCount: 40 }),
    ],
  },
};

describe("scoreSlackProposal", () => {
  it("passes incidents and launches folded into engineering with projects kept as circles", () => {
    const score = scoreSlackProposal({
      named,
      proposal: {
        groups: [
          { name: "Engineering", emoji: "🛠️", channelIds: ["C6"], reason: "Engineering" },
          { name: "Design", emoji: "🎨", channelIds: ["C4"], reason: "Design work" },
          { name: "Atlas", emoji: "🗺️", channelIds: ["C8"], reason: "A standing team" },
        ],
        folds: [
          { channelId: "C2", into: "Engineering", reason: "An API outage" },
          { channelId: "C3", into: "Engineering", reason: "A database outage" },
          { channelId: "C7", into: "General", reason: "A launch everyone followed" },
        ],
        skipped: [{ channelId: "C5", reason: "archived" }],
      },
    });

    expect(score.passed).toBe(score.total);
    expect(score.integrity).toMatchObject({
      channels: 8,
      rawAssigned: 7,
      rawUnknownIds: 0,
      rawFolds: 3,
      groups: 4,
      folds: 3,
      skipped: 1,
      assigned: 8,
    });
  });

  it("fails grouped incidents, stray fold targets, folded projects and skipped incidents", () => {
    const score = scoreSlackProposal({
      named,
      proposal: {
        groups: [
          { name: "Incidents", emoji: "🚨", channelIds: ["C2", "C9"], reason: "" },
          { name: "Design", emoji: "🎨", channelIds: ["C4", "C2"], reason: "" },
          { name: "Engineering", emoji: "🛠️", channelIds: ["C6"], reason: "" },
        ],
        folds: [
          { channelId: "C7", into: "Design", reason: "" },
          { channelId: "C8", into: "Engineering", reason: "" },
        ],
        skipped: [{ channelId: "C3", reason: "archived" }],
      },
    });

    expect(score.checks).toEqual({
      schemaValid: true,
      everyChannelOnce: true,
      generalIsGeneral: true,
      archivedSkipped: true,
      ephemeralFolded: false,
      archivedIncidentsFolded: false,
      foldTargetsEngineering: false,
      longProjectsGrouped: false,
      liveChannelsNotFolded: true,
      genericSocialMerged: true,
      topicalSocialApart: true,
      socialKept: true,
      uniqueNames: true,
    });
    expect(score.integrity).toMatchObject({ rawUnknownIds: 1, rawDuplicateIds: 1, folds: 2 });
  });
});

const live: NamedSlackEvalFixture = {
  name: "live",
  fixture: {
    workspaceName: "Live",
    description: "",
    channels: [
      channel("C1", "general", { isGeneral: true, newestMessageAt: new Date("2026-09-27") }),
      channel("C2", "eng", { newestMessageAt: new Date("2026-09-27") }),
      channel("C3", "incident-api", { newestMessageAt: new Date("2026-09-25") }),
      channel("C4", "incident-db", { newestMessageAt: new Date("2026-06-01") }),
      channel("C5", "proj-small", { memberCount: 5, newestMessageAt: new Date("2026-09-26") }),
    ],
  },
};

describe("scoreSlackProposal live channels", () => {
  it("keeps live channels unfolded and still expects quiet incidents to fold", () => {
    const proposal = (folds: ReadonlyArray<string>) =>
      scoreSlackProposal({
        named: live,
        proposal: {
          groups: [
            {
              name: "Engineering",
              emoji: "🛠️",
              channelIds: ["C2", ...Array.filter(["C3", "C5"], (id) => !folds.includes(id))],
              reason: "",
            },
          ],
          folds: Array.map(folds, (channelId) => ({ channelId, into: "Engineering", reason: "" })),
          skipped: [],
        },
      });

    expect(proposal(["C4"]).passed).toBe(proposal(["C4"]).total);
    expect(proposal(["C3", "C4", "C5"]).checks).toMatchObject({
      ephemeralFolded: true,
      liveChannelsNotFolded: false,
    });
  });
});

const social: NamedSlackEvalFixture = {
  name: "social",
  fixture: {
    workspaceName: "Social",
    description: "",
    channels: [
      channel("C1", "general", { isGeneral: true }),
      channel("C2", "random"),
      channel("C3", "watercooler"),
      channel("C4", "off-topic"),
      channel("C5", "cats"),
      channel("C6", "music"),
      channel("C7", "eng"),
    ],
  },
};

describe("scoreSlackProposal social channels", () => {
  it("passes one merged generic circle with topical circles kept apart", () => {
    const score = scoreSlackProposal({
      named: social,
      proposal: {
        groups: [
          {
            name: "Hangout",
            emoji: "☕",
            channelIds: ["C2", "C3", "C4"],
            reason: "Merged #random, #watercooler and #off-topic.",
          },
          { name: "Cats", emoji: "🐈", channelIds: ["C5"], reason: "" },
          { name: "Music", emoji: "🎵", channelIds: ["C6"], reason: "" },
          { name: "Engineering", emoji: "🛠️", channelIds: ["C7"], reason: "" },
        ],
        folds: [],
        skipped: [],
      },
    });

    expect(score.passed).toBe(score.total);
    expect(score.integrity).toMatchObject({ genericSocial: 3, topicalSocial: 2 });
  });

  it("fails split generic channels, topical merges and social skips", () => {
    const score = scoreSlackProposal({
      named: social,
      proposal: {
        groups: [
          { name: "Random", emoji: "🎲", channelIds: ["C2", "C5"], reason: "" },
          { name: "Watercooler", emoji: "☕", channelIds: ["C3"], reason: "" },
          { name: "Engineering", emoji: "🛠️", channelIds: ["C7"], reason: "" },
        ],
        folds: [],
        skipped: [
          { channelId: "C4", reason: "empty" },
          { channelId: "C6", reason: "empty" },
        ],
      },
    });

    expect(score.checks).toMatchObject({
      genericSocialMerged: false,
      topicalSocialApart: false,
      socialKept: false,
    });
  });
});

describe("scoreSlackRun", () => {
  it("counts expected, completed, empty and failed results before scoring", () => {
    const proposal = { groups: [], folds: [], skipped: [] };
    const report = scoreSlackRun({
      fixtures: [named],
      artifact: {
        mode: "run",
        createdAt: "2026-09-24T00:00:00.000Z",
        promptVersion: "test",
        runs: 2,
        results: [
          { fixture: "tiny", run: 1, source: "model", model: "m", costUsd: 0.01, proposal },
          { fixture: "gone", run: 1, source: "empty", model: null, costUsd: null, proposal },
        ],
        failures: [{ fixture: "tiny", run: 2, error: "MalformedOutput" }],
      },
    });

    expect(report.integrity).toEqual({
      expectedResults: 2,
      completedResults: 2,
      modelResults: 1,
      emptyResults: 1,
      failedResults: 1,
      unmatchedFixtures: ["gone"],
      costUsd: 0.01,
    });
    expect(report.scores).toHaveLength(1);
  });
});
