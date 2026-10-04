import type { ScheduleSlackProbeOptions } from "#slackImport/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { type PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import {
  AgentEnvironmentEncryption,
  AiObservabilityDisabled,
  Slack,
  TypeSafe,
} from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { GROUPING_PROMPT_VERSION } from "@reintersect/slack-export/grouping";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Cause, Duration, Effect, Exit, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { AddJobError } from "#exports/errors/index";
import { SlackImportProposeCircles } from "#jobs/slackImportProposeCircles";
import { SLACK_GROUPING_NAMING_DEFAULT_MODEL } from "#slackImport/grouping/config";
import {
  SlackImportScheduling,
  SlackImportSchedulingRecorder,
  SlackImportSchedulingTest,
} from "#slackImport/scheduling";

const IMPORT_ID = "slack-import-proposal";

const fake = vi.hoisted(() => ({
  naming: "success" as "success" | "fail",
  escalation: "stub" as "stub" | "unreachable",
  evidenceReady: true,
  evidenceCalls: 0,
  groupWriteFailures: 0,
  probeScheduleFailures: 0,
  communityHeader: /^#(\d+) \(\d+ channels\)[^\n]*\n([^|\n]+)/gm,
  streamCalls: [] as Array<{ readonly prompt: string; readonly schemaName: string }>,
  embeddingCalls: 0,
  escalationCalls: 0,
}));

vi.mock("#ai/streamObject", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai/streamObject")>();
  const { Array: Arr, Effect: EffectRuntime } = await import("effect");

  const namedCircles = (prompt: string) =>
    Arr.map(Arr.fromIterable(prompt.matchAll(fake.communityHeader)), ([, id, firstChannel]) => ({
      communityId: globalThis.Number(id),
      name: `Team ${firstChannel.trim().split("-")[0]}`,
      emoji: "🙂",
      description: `Work around ${firstChannel.trim()}`,
      kind: "team" as const,
      coherent: true,
    }));

  return {
    ...actual,
    streamObject: (call: (typeof fake.streamCalls)[number]) =>
      EffectRuntime.suspend(() => {
        fake.streamCalls.push(call);

        if (fake.naming === "fail") {
          return EffectRuntime.fail(
            new actual.StreamObjectError({ reason: "malformed", message: "Expected circles" }),
          );
        }

        return EffectRuntime.succeed(
          call.schemaName === "circle_naming"
            ? { value: { circles: namedCircles(call.prompt) }, usage: {}, costUsd: 0.01 }
            : { value: { merges: [], renames: [] }, usage: {}, costUsd: 0.02 },
        );
      }),
  };
});

vi.mock("#ai/embeddings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai/embeddings")>();
  const { Effect: EffectRuntime } = await import("effect");

  const vectorFor = (text: string) => {
    if (text.startsWith("eng")) return [1, 0.1, 0, 0];
    if (text.startsWith("sales")) return [0.1, 1, 0, 0];
    if (text.startsWith("design")) return [0, 0, 0, 1];

    return [0, 0, 1, 0];
  };

  return {
    ...actual,
    embedTexts: (options: { readonly model: string; readonly texts: ReadonlyArray<string> }) =>
      EffectRuntime.sync(() => {
        fake.embeddingCalls += 1;

        return {
          vectors: options.texts.map(vectorFor),
          model: options.model,
          inputTokens: 0,
          costUsd: null,
        };
      }),
  };
});

vi.mock("#ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    generateObject: () =>
      EffectRuntime.fail({ _tag: "MalformedOutput", message: "Escalation model unreachable" }),
  };
});

vi.mock("#slackImport/grouping/escalation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#slackImport/grouping/escalation")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    runEscalation: (options: Parameters<typeof actual.runEscalation>[0]) =>
      EffectRuntime.suspend(() => {
        fake.escalationCalls += 1;

        return fake.escalation === "unreachable"
          ? actual.runEscalation(options)
          : EffectRuntime.succeed({ classifier: "llm" as const, answers: [], costUsd: 0.004 });
      }),
  };
});

vi.mock("#slackImport/activitySweep", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ensureActivityEvidence: () =>
      EffectRuntime.sync(() => {
        fake.evidenceCalls += 1;

        return fake.evidenceReady;
      }),
  };
});

const FlakyPrismaClient = Layer.effect(
  PrismaClientService,
  Effect.map(
    PrismaClientService,
    (client) =>
      client.$extends({
        query: {
          slackImportGroup: {
            createMany: ({ args, query }) => {
              if (fake.groupWriteFailures === 0) return query(args);

              fake.groupWriteFailures -= 1;

              return Promise.reject(new Error("database unavailable"));
            },
          },
        },
      }) as unknown as PrismaClient,
  ),
);

const FlakyProbeScheduling = Layer.effect(
  SlackImportScheduling,
  Effect.map(SlackImportScheduling, (scheduling) => ({
    ...scheduling,
    probe: (options: ScheduleSlackProbeOptions) =>
      Effect.suspend(() => {
        if (fake.probeScheduleFailures === 0) return scheduling.probe(options);

        fake.probeScheduleFailures -= 1;

        return Effect.fail(
          new AddJobError({ jobId: "slack-import-probe-activity", originalError: Option.none() }),
        );
      }),
  })),
);

const dbsLayer = createAllDbsLayer({ seed: true });

const testLayer = Layer.mergeAll(
  dbsLayer,
  Layer.fresh(PrismaService.Default).pipe(
    Layer.provide(FlakyPrismaClient),
    Layer.provide(dbsLayer),
  ),
  AiObservabilityDisabled,
  SlackImportSchedulingTest,
  FlakyProbeScheduling.pipe(Layer.provide(SlackImportSchedulingTest)),
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
  Layer.succeed(Slack, {} as never),
  Layer.succeed(AgentEnvironmentEncryption, {} as never),
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: false,
      systemOne: () => Effect.die("The proposal tests stub escalation"),
    }),
  ),
);

const OLD_MESSAGE_AT = new Date("2026-06-01T00:00:00.000Z");

const channel = (slackChannelId: string, name: string, memberSlackIds: ReadonlyArray<string>) => ({
  importId: IMPORT_ID,
  slackChannelId,
  name,
  memberCount: memberSlackIds.length,
  memberSlackIds: [...memberSlackIds],
  activeDaysInWindow: 4,
});

const teamChannels = (team: string, prefix: string, members: string) =>
  Array.map(["backend", "frontend", "infra", "oncall"], (area, position) => ({
    ...channel(
      `${prefix}${position + 1}`,
      `${team}-${area}`,
      Array.map([1, 2, 3], (offset) => `${members}${((position + offset) % 6) + 1}`),
    ),
    topic: `${team} team work`,
  }));

const PEOPLE = [
  ...Array.flatMap(["E", "S"], (team) => Array.map(Array.range(1, 6), (n) => `${team}${n}`)),
  "D1",
  "D2",
];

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
  yield* db.slackImportPerson.createMany({
    data: Array.map(PEOPLE, (slackUserId) => ({
      importId: IMPORT_ID,
      slackUserId,
      displayName: slackUserId,
    })),
  });
  yield* db.slackImportChannel.createMany({
    data: [
      { ...channel("C01", "general", ["E1", "S1"]), isGeneral: true },
      ...teamChannels("eng", "C1", "E"),
      ...teamChannels("sales", "C2", "S"),
      { ...channel("C30", "book-club", ["E1", "S1"]), activeDaysInWindow: 0 },
      { ...channel("C31", "old-launch", ["S1", "S2"]), isArchived: true },
      {
        ...channel("C32", "design-lab", ["D1", "D2"]),
        topic: "Critiques",
        activeDaysInWindow: null,
      },
      {
        ...channel("C33", "incident-db-outage", ["E1", "E2"]),
        isArchived: true,
        newestMessageAt: OLD_MESSAGE_AT,
      },
    ],
  });
  yield* db.slackImportChannel.update({
    where: { importId_slackChannelId: { importId: IMPORT_ID, slackChannelId: "C11" } },
    data: { groupId: "stale-group" },
  });

  return general;
});

const EXTRA_TEAMS = ["atlas", "boreal", "cobalt", "delta", "ember", "fjord", "garnet", "harbor"];

const seedExtraTeams = Effect.gen(function* () {
  const db = yield* PrismaService;

  const members = Array.map(EXTRA_TEAMS, (_, position) => String.fromCharCode(70 + position));

  yield* db.slackImportPerson.createMany({
    data: Array.flatMap(members, (member) =>
      Array.map(Array.range(1, 6), (n) => ({
        importId: IMPORT_ID,
        slackUserId: `${member}${n}`,
        displayName: `${member}${n}`,
      })),
    ),
  });
  yield* db.slackImportChannel.createMany({
    data: Array.flatMap(EXTRA_TEAMS, (team, position) =>
      teamChannels(team, `C${position + 4}`, members[position] ?? "F"),
    ),
  });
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
    groupNames: Array.map(imported.groups, ({ name }) => name),
    groups: Object.fromEntries(
      Array.map(imported.groups, (group) => [
        group.name,
        {
          confirmed: group.confirmed,
          teamId: group.teamId,
          channels: Array.map(group.channels, ({ slackChannelId }) => slackChannelId).sort(),
        },
      ]),
    ),
    decisions: Object.fromEntries(
      Array.map(imported.channels, (row) => [
        row.slackChannelId,
        [row.decision, row.skipReason ?? row.proposedReason ?? null],
      ]),
    ),
    probeQueued: Array.filterMap(imported.channels, (row) =>
      Option.as(Option.fromNullable(row.activityProbeQueuedAt), row.slackChannelId),
    ),
  };
});

const scheduledCalls = Effect.flatMap(SlackImportSchedulingRecorder, Ref.get);

const run = (request: number) =>
  SlackImportProposeCircles.run({ importId: IMPORT_ID, request }, Option.none());

const reset = (naming: typeof fake.naming) =>
  Effect.sync(() => {
    fake.naming = naming;
    fake.escalation = "stub";
    fake.evidenceReady = true;
    fake.evidenceCalls = 0;
    fake.groupWriteFailures = 0;
    fake.probeScheduleFailures = 0;
    fake.streamCalls.length = 0;
    fake.embeddingCalls = 0;
    fake.escalationCalls = 0;
  });

const namingCalls = () =>
  Array.filter(fake.streamCalls, (call) => call.schemaName === "circle_naming");

describe("SlackImportProposeCircles", () => {
  it.effect("writes the grouped proposal and schedules the activity probe", () =>
    Effect.gen(function* () {
      yield* reset("success");

      const general = yield* seed;

      yield* run(0);

      const { imported, groupNames, groups, decisions, probeQueued } = yield* loadProposal;

      expect(fake.evidenceCalls).toBe(1);
      expect(namingCalls()).toHaveLength(1);
      expect(fake.embeddingCalls).toBe(1);
      expect(fake.escalationCalls).toBe(1);
      expect(Array.take(groupNames, 2)).toEqual(["Kept", "General"]);
      expect(groupNames).not.toContain("Stale");
      expect(groups).toEqual({
        Kept: { confirmed: true, teamId: BRUNO_TEAM_ID, channels: [] },
        General: { confirmed: false, teamId: general.id, channels: ["C01"] },
        "Team eng": {
          confirmed: false,
          teamId: null,
          channels: ["C11", "C12", "C13", "C14", "C33"],
        },
        "Team sales": { confirmed: false, teamId: null, channels: ["C21", "C22", "C23", "C24"] },
        "Team design": { confirmed: false, teamId: null, channels: ["C32"] },
      });
      expect(decisions).toMatchObject({
        C11: ["merge", expect.stringMatching(/^Work around eng-/)],
        C30: ["skip", "inactive"],
        C31: ["skip", "archived"],
        C32: ["keep", "Work around design-lab"],
        C33: ["fold", "Short-lived incident channel"],
      });
      expect(probeQueued).toEqual(["C32"]);
      expect(imported).toMatchObject({ proposalStatus: "completed", probeStatus: "queued" });
      expect(imported.private).toMatchObject({
        proposalSource: "pipeline",
        proposalModel: SLACK_GROUPING_NAMING_DEFAULT_MODEL,
        proposalPromptVersion: GROUPING_PROMPT_VERSION,
        proposalRequestCount: 1,
        proposalDraftRequest: 0,
      });
      expect(imported.private?.proposalCostUsd).toBeCloseTo(0.01 + 0.02 + 0.004);
      expect(yield* scheduledCalls).toEqual([
        { job: "probe", importId: IMPORT_ID, continuation: 0 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("gives a channel shared with another Slack workspace its own circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset("success");
      yield* seed;
      yield* db.slackImportChannel.update({
        where: { importId_slackChannelId: { importId: IMPORT_ID, slackChannelId: "C12" } },
        data: { sharedWithTeamIds: ["TPARTNER"] },
      });
      yield* run(0);

      const { groups, decisions } = yield* loadProposal;

      expect(groups).toMatchObject({
        "Team eng": { confirmed: false, channels: ["C11", "C13", "C14", "C33"] },
        "eng-frontend": { confirmed: false, teamId: null, channels: ["C12"] },
      });
      expect(decisions).toMatchObject({ C12: ["keep", "Built around #eng-frontend"] });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reuses the saved draft when a database write fails after naming", () =>
    Effect.gen(function* () {
      yield* reset("success");
      yield* seed;
      yield* Effect.sync(() => {
        fake.groupWriteFailures = 1;
      });

      const failed = yield* Effect.exit(run(2));
      const afterFailure = yield* loadProposal;

      expect(Exit.isFailure(failed)).toBe(true);
      expect(afterFailure.groupNames).toEqual(["Stale", "Kept"]);
      expect(afterFailure.imported.proposalStatus).toBe("running");
      expect(afterFailure.imported.private?.proposalDraftRequest).toBe(2);

      yield* run(2);

      const { imported, groups } = yield* loadProposal;

      expect(namingCalls()).toHaveLength(1);
      expect(fake.embeddingCalls).toBe(1);
      expect(fake.escalationCalls).toBe(1);
      expect(groups["Team eng"]?.channels).toEqual(["C11", "C12", "C13", "C14", "C33"]);
      expect(imported.proposalStatus).toBe("completed");
      expect(imported.private?.proposalRequestCount).toBe(3);
      expect(yield* scheduledCalls).toEqual([
        { job: "probe", importId: IMPORT_ID, continuation: 2 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("only finishes the follow-ups when a retry finds its proposal applied", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* reset("success");
      yield* seed;
      yield* db.slackImport.update({
        where: { id: IMPORT_ID },
        data: { createdByMemberId: BRUNO_MEMBER_ID },
      });
      yield* Effect.sync(() => {
        fake.probeScheduleFailures = 1;
      });

      const failed = yield* Effect.exit(run(0));
      const afterFailure = yield* loadProposal;

      expect(Exit.isFailure(failed)).toBe(true);
      expect(afterFailure.imported).toMatchObject({
        proposalStatus: "completed",
        probeStatus: "queued",
      });
      expect(afterFailure.imported.private?.proposalRequestCount).toBe(1);
      expect(yield* scheduledCalls).toEqual([]);

      yield* run(0);

      const retried = yield* loadProposal;
      const proposed = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_circles_proposed",
      );

      expect(Array.map(retried.imported.groups, ({ id }) => id)).toEqual(
        Array.map(afterFailure.imported.groups, ({ id }) => id),
      );
      expect(namingCalls()).toHaveLength(1);
      expect(fake.embeddingCalls).toBe(1);
      expect(fake.escalationCalls).toBe(1);
      expect(retried.imported).toMatchObject({
        proposalStatus: "completed",
        probeStatus: "queued",
      });
      expect(retried.imported.private?.proposalRequestCount).toBe(1);
      expect(proposed).toHaveLength(1);
      expect(proposed[0]?.properties).toMatchObject({ import_id: IMPORT_ID, request: 0 });
      expect(yield* scheduledCalls).toEqual([
        { job: "probe", importId: IMPORT_ID, continuation: 0 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("completes with names built from the channels when every naming call fails", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* reset("fail");
      yield* seed;
      yield* run(1);

      const { imported, groups, decisions } = yield* loadProposal;
      const failures = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_failed",
      );

      expect(namingCalls().length).toBeGreaterThan(0);
      expect(fake.escalationCalls).toBe(1);
      expect(groups).toMatchObject({
        Engineering: { confirmed: false, channels: ["C11", "C12", "C13", "C14", "C33"] },
        Sales: { confirmed: false, channels: ["C21", "C22", "C23", "C24"] },
        "Design Lab": { confirmed: false, channels: ["C32"] },
      });
      expect(decisions).toMatchObject({ C30: ["skip", "inactive"], C31: ["skip", "archived"] });
      expect(imported).toMatchObject({
        status: "active",
        failureCode: null,
        proposalStatus: "completed",
      });
      expect(imported.private?.proposalRequestCount).toBe(2);
      expect(failures).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("places and flags escalated channels when every escalation request fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset("success");
      yield* seed;
      yield* seedExtraTeams;

      fake.escalation = "unreachable";

      yield* run(0);

      const { imported, decisions } = yield* loadProposal;
      const design = yield* db.slackImportChannel.findUniqueOrThrow({
        where: { importId_slackChannelId: { importId: IMPORT_ID, slackChannelId: "C32" } },
      });
      const unplaced = yield* db.slackImportChannel.count({
        where: { importId: IMPORT_ID, decision: { not: "skip" }, groupId: null },
      });

      expect(fake.escalationCalls).toBe(1);
      expect(imported.proposalStatus).toBe("completed");
      expect(decisions.C32?.[0]).not.toBe("skip");
      expect(design).toMatchObject({ needsReview: true, groupId: expect.any(String) });
      expect(unplaced).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stops before grouping when the activity evidence cannot be gathered", () =>
    Effect.gen(function* () {
      yield* reset("success");
      yield* seed;
      yield* Effect.sync(() => {
        fake.evidenceReady = false;
      });
      yield* run(0);

      const { groupNames } = yield* loadProposal;

      expect(fake.evidenceCalls).toBe(1);
      expect(fake.streamCalls).toEqual([]);
      expect(fake.embeddingCalls).toBe(0);
      expect(fake.escalationCalls).toBe(0);
      expect(groupNames).toEqual(["Stale", "Kept"]);
      expect(yield* scheduledCalls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reports evidence, flags and sweep coverage on the proposed event", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* reset("success");
      yield* seed;
      yield* db.slackImport.update({
        where: { id: IMPORT_ID },
        data: { createdByMemberId: BRUNO_MEMBER_ID, activitySweepPages: 7 },
      });
      yield* db.slackImportChannel.create({
        data: {
          ...channel("C34", "deploys", ["E1"]),
          sampledMessageCount: 12,
          botMessageCount: 12,
          humanAuthorCount: 0,
          botNames: ["GitHub"],
        },
      });
      yield* db.slackImportChannel.update({
        where: { importId_slackChannelId: { importId: IMPORT_ID, slackChannelId: "C21" } },
        data: { activityCoveredSince: new Date(-Duration.toMillis(Duration.days(90))) },
      });
      yield* run(0);

      const { decisions } = yield* loadProposal;
      const proposed = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_circles_proposed",
      );

      expect(decisions).toMatchObject({ C34: ["skip", "botFeed"] });
      expect(proposed).toHaveLength(1);
      expect(proposed[0]?.properties).toMatchObject({
        import_id: IMPORT_ID,
        request: 0,
        inactive: 1,
        bot_feeds: 1,
        bot_feeds_from_evidence: 1,
        flagged: 0,
        merged_for_cap: 0,
        sweep_pages: 7,
        sweep_coverage_days: 90,
      });
      expect(proposed[0]?.properties).not.toHaveProperty("quiet");
      expect(proposed[0]?.properties).not.toHaveProperty("reconnect_required");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes an empty proposal when no channel reaches the graph", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* reset("success");
      yield* seed;
      yield* db.slackImportChannel.updateMany({
        where: { importId: IMPORT_ID, isGeneral: false },
        data: { isArchived: true },
      });
      yield* run(0);

      const { imported, groupNames, decisions } = yield* loadProposal;

      expect(namingCalls()).toEqual([]);
      expect(groupNames).toEqual(["Kept", "General"]);
      expect(decisions).toMatchObject({
        C11: ["skip", "archived"],
        C33: ["fold", "Short-lived incident channel"],
      });
      expect(imported.proposalStatus).toBe("completed");
      expect(imported.private).toMatchObject({ proposalSource: "empty", proposalRequestCount: 1 });
      expect(yield* scheduledCalls).toEqual([]);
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

      const { imported, groupNames } = yield* loadProposal;

      expect(fake.streamCalls).toEqual([]);
      expect(fake.embeddingCalls).toBe(0);
      expect(groupNames).toEqual(["Stale", "Kept"]);
      expect(imported.proposalStatus).toBe("queued");
      expect(yield* scheduledCalls).toEqual([]);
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
