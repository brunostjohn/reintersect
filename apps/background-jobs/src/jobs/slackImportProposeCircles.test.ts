import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { CIRCLE_PROPOSAL_PROMPT_VERSION } from "@reintersect/slack-export/proposal";
import { BRUNO_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Cause, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { SlackImportProposeCircles } from "#jobs/slackImportProposeCircles";

const IMPORT_ID = "slack-import-proposal";

const model = vi.hoisted(() => ({
  mode: "success" as "success" | "folds" | "invalid" | "hang",
  calls: [] as Array<{ readonly prompt: string; readonly observability: unknown }>,
}));

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    generateObject: ({
      prompt,
      observability,
    }: {
      readonly prompt: string;
      readonly observability: unknown;
    }) =>
      EffectRuntime.suspend(() => {
        model.calls.push({ prompt, observability });

        if (model.mode === "invalid") {
          return EffectRuntime.fail({ _tag: "MalformedOutput", message: "Expected groups" });
        }

        if (model.mode === "hang") return EffectRuntime.never;

        return EffectRuntime.succeed({
          value: {
            groups: [
              {
                name: "Incidents",
                emoji: "🚨",
                channelIds: ["C2", "C3"],
                reason: "Both channels track production incidents.",
              },
              { name: "Engineering", emoji: "🛠️", channelIds: ["C4", "C404"], reason: "" },
              { name: "Social", emoji: "🎉", channelIds: ["C5"], reason: "Off-topic chat." },
            ],
            folds:
              model.mode === "folds"
                ? [{ channelId: "C3", into: "Engineering", reason: "One API outage." }]
                : [],
            skipped: [],
          },
          usage: {},
          costUsd: 0.012,
        });
      }),
  };
});

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  AiObservabilityDisabled,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
);

const channel = (slackChannelId: string, name: string) => ({
  importId: IMPORT_ID,
  slackChannelId,
  name,
  memberCount: 4,
  activeDaysInWindow: null,
});

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  const general = yield* db.team.create({
    data: { name: "General", emoji: "💬", slug: "general", orgId: REINTERSECT_ORG_ID },
  });

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      source: "oauth",
      slackTeamName: "Acme",
      snapshotStatus: "completed",
      proposalStatus: "queued",
      groups: {
        create: [
          { id: "stale-group", name: "Stale", emoji: "🧹", position: 0 },
          {
            id: "kept-group",
            name: "Kept",
            emoji: "📌",
            position: 1,
            confirmed: true,
            teamId: BRUNO_TEAM_ID,
          },
        ],
      },
    },
  });
  yield* db.slackImportChannel.createMany({
    data: [
      { ...channel("C1", "general"), isGeneral: true },
      { ...channel("C2", "incident-db"), groupId: "stale-group" },
      channel("C3", "incident-api"),
      channel("C4", "eng"),
      channel("C5", "random"),
      { ...channel("C6", "old"), isArchived: true },
      { ...channel("C7", "leadership"), isPrivate: true },
      { ...channel("C8", "ghost-town"), memberCount: 0 },
      channel("C9", "design"),
    ],
  });

  return general;
});

const loadProposal = Effect.gen(function* () {
  const db = yield* PrismaService;

  const imported = yield* db.slackImport.findUniqueOrThrow({
    where: { id: IMPORT_ID },
    include: {
      private: true,
      groups: { orderBy: { position: "asc" }, include: { channels: true } },
      channels: { orderBy: { slackChannelId: "asc" } },
    },
  });

  return {
    imported,
    groups: Array.map(imported.groups, (group) => ({
      name: group.name,
      emoji: group.emoji,
      isGeneral: group.isGeneral,
      confirmed: group.confirmed,
      teamId: group.teamId,
      channels: Array.map(group.channels, ({ slackChannelId }) => slackChannelId).sort(),
    })),
    decisions: Object.fromEntries(
      Array.map(imported.channels, (row) => [
        row.slackChannelId,
        [row.decision, row.skipReason ?? row.proposedReason ?? null],
      ]),
    ),
  };
});

const run = (request: number) =>
  SlackImportProposeCircles.run({ importId: IMPORT_ID, request }, Option.none());

const reset = (mode: typeof model.mode) =>
  Effect.sync(() => {
    model.mode = mode;
    model.calls.length = 0;
  });

describe("SlackImportProposeCircles", () => {
  it.effect("replaces unconfirmed groups with the normalized model proposal", () =>
    Effect.gen(function* () {
      yield* reset("success");

      const general = yield* seed;

      yield* run(0);

      const { imported, groups, decisions } = yield* loadProposal;

      expect(model.calls).toHaveLength(1);
      expect(model.calls[0]?.observability).toEqual({
        spanName: "slack_circle_proposal",
        prompt: { name: "slack_circle_proposal", version: CIRCLE_PROPOSAL_PROMPT_VERSION },
        properties: { import_id: IMPORT_ID },
      });
      expect(model.calls[0]?.prompt).not.toContain('"C6"');
      expect(model.calls[0]?.prompt).toContain('"C7"');
      expect(groups).toEqual([
        {
          name: "Kept",
          emoji: "📌",
          isGeneral: false,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
          channels: [],
        },
        {
          name: "General",
          emoji: "💬",
          isGeneral: true,
          confirmed: false,
          teamId: general.id,
          channels: ["C1"],
        },
        {
          name: "Incidents",
          emoji: "🚨",
          isGeneral: false,
          confirmed: false,
          teamId: null,
          channels: ["C2", "C3"],
        },
        {
          name: "Engineering",
          emoji: "🛠️",
          isGeneral: false,
          confirmed: false,
          teamId: null,
          channels: ["C4"],
        },
        {
          name: "Social",
          emoji: "🎉",
          isGeneral: false,
          confirmed: false,
          teamId: null,
          channels: ["C5"],
        },
        {
          name: "Leadership",
          emoji: "💬",
          isGeneral: false,
          confirmed: false,
          teamId: null,
          channels: ["C7"],
        },
        {
          name: "Design",
          emoji: "💬",
          isGeneral: false,
          confirmed: false,
          teamId: null,
          channels: ["C9"],
        },
      ]);
      expect(decisions).toMatchObject({
        C2: ["merge", "Both channels track production incidents."],
        C4: ["keep", null],
        C5: ["keep", "Off-topic chat."],
        C6: ["skip", "archived"],
        C7: ["keep", null],
        C8: ["skip", "empty"],
      });
      expect(imported.proposalStatus).toBe("completed");
      expect(imported.private).toMatchObject({
        proposalSource: "model",
        proposalModel: "anthropic/claude-sonnet-5",
        proposalPromptVersion: CIRCLE_PROPOSAL_PROMPT_VERSION,
        proposalCostUsd: 0.012,
        proposalRequestCount: 1,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("persists folds under their target circle and keeps archived incidents", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset("folds");
      yield* seed;
      yield* db.slackImportChannel.create({
        data: {
          ...channel("C10", "incident-2025-dns"),
          isArchived: true,
          memberSlackIds: ["U1"],
          newestMessageAt: new Date("2025-10-01T00:00:00.000Z"),
        },
      });
      yield* run(0);

      const { groups, decisions } = yield* loadProposal;
      const rows = yield* db.slackImportChannel.findMany({
        where: { importId: IMPORT_ID, decision: "fold" },
        orderBy: { slackChannelId: "asc" },
        include: { group: { select: { name: true } } },
      });
      const engineering = Array.findFirst(groups, ({ name }) => name === "Engineering");

      expect(
        Array.map(rows, ({ slackChannelId, group, skipReason, proposedReason }) => [
          slackChannelId,
          group?.name,
          skipReason,
          proposedReason,
        ]),
      ).toEqual([
        ["C10", "General", null, null],
        ["C3", "Engineering", null, "One API outage."],
      ]);
      expect(Option.map(engineering, ({ channels }) => channels)).toEqual(
        Option.some(["C3", "C4"]),
      );
      expect(decisions).toMatchObject({ C3: ["fold", "One API outage."], C10: ["fold", null] });
      expect(decisions).toMatchObject({
        C2: ["keep", "Both channels track production incidents."],
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the proposal track when the model output is invalid", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* reset("invalid");
      yield* seed;
      yield* run(1);

      const { imported, groups } = yield* loadProposal;
      const failures = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_failed",
      );

      expect(model.calls).toHaveLength(1);
      expect(Array.map(groups, ({ name }) => name)).toEqual(["Stale", "Kept"]);
      expect(imported).toMatchObject({
        status: "active",
        failureCode: null,
        proposalStatus: "failed",
      });
      expect(failures).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the proposal track when the model keeps timing out", () =>
    Effect.gen(function* () {
      yield* reset("hang");
      yield* seed;

      const fiber = yield* Effect.fork(run(0));

      yield* TestClock.adjust("30 minutes");
      yield* Fiber.join(fiber);

      const { imported } = yield* loadProposal;

      expect(model.calls.length).toBeGreaterThan(1);
      expect(imported).toMatchObject({ status: "active", proposalStatus: "failed" });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes an empty proposal without the model when no channel is a candidate", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset("success");

      const general = yield* seed;

      yield* db.slackImportChannel.deleteMany({
        where: { importId: IMPORT_ID, slackChannelId: { in: ["C2", "C3"] } },
      });
      yield* db.slackImportChannel.updateMany({
        where: { importId: IMPORT_ID, slackChannelId: { in: ["C4", "C5", "C7", "C9"] } },
        data: { isArchived: true },
      });
      yield* run(0);

      const { imported, groups, decisions } = yield* loadProposal;

      expect(model.calls).toHaveLength(0);
      expect(Array.map(groups, ({ name, teamId }) => [name, teamId])).toEqual([
        ["Kept", BRUNO_TEAM_ID],
        ["General", general.id],
      ]);
      expect(decisions).toMatchObject({ C4: ["skip", "archived"], C5: ["skip", "archived"] });
      expect(imported.proposalStatus).toBe("completed");
      expect(imported.private).toMatchObject({
        proposalSource: "empty",
        proposalModel: null,
        proposalPromptVersion: null,
        proposalRequestCount: 1,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves confirmed circles alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset("success");
      yield* seed;
      yield* db.slackImport.update({
        where: { id: IMPORT_ID },
        data: { circlesConfirmedAt: new Date() },
      });
      yield* run(0);

      const { imported, groups } = yield* loadProposal;

      expect(model.calls).toHaveLength(0);
      expect(Array.map(groups, ({ name }) => name)).toEqual(["Stale", "Kept"]);
      expect(imported.proposalStatus).toBe("queued");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks the proposal failed without failing the import", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* SlackImportProposeCircles.onFinalFailure?.(
        { importId: IMPORT_ID, request: 0 },
        Cause.die("database unavailable"),
      ) ?? Effect.void;

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ status: "active", proposalStatus: "failed" });
    }).pipe(Effect.provide(testLayer)),
  );
});
