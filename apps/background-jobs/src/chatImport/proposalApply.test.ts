import type { GroupingResult } from "@reintersect/chat-import/grouping";
import type { NormalizedProposal } from "@reintersect/chat-import/proposal";
import { describe, expect, it } from "@effect/vitest";
import { type PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { BRUNO_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { applyProposal } from "#chatImport/proposalApply";

const IMPORT_ID = "chat-import-proposal-apply";

const recorder: { readonly operations: string[] } = { operations: [] };

const RecordingPrismaClient = Layer.effect(
  PrismaClientService,
  Effect.map(
    PrismaClientService,
    (client) =>
      client.$extends({
        query: {
          $allOperations: ({ operation, args, query }) => {
            recorder.operations.push(operation);
            return query(args);
          },
        },
      }) as unknown as PrismaClient,
  ),
);

const dbsLayer = createAllDbsLayer({ seed: true });

const testLayer = Layer.merge(
  dbsLayer,
  Layer.fresh(PrismaService.Default).pipe(
    Layer.provide(RecordingPrismaClient),
    Layer.provide(dbsLayer),
  ),
);

const metadata = {
  model: "openai/gpt-6-luna",
  source: "pipeline" as const,
  costUsd: 0.021,
  promptVersion: "grouping-v1",
};

interface ChannelLists {
  readonly probe: ReadonlyArray<string>;
  readonly review?: ReadonlyArray<string>;
}

const groupingResult = (
  proposal: NormalizedProposal,
  { probe, review = [] }: ChannelLists,
): GroupingResult => ({
  ...proposal,
  probeChannelIds: probe,
  reviewChannelIds: review,
  stats: {
    circles: proposal.groups.length,
    escalated: 0,
    inactive: Array.filter(proposal.skipped, ({ reason }) => reason === "inactive").length,
    botFeeds: Array.filter(proposal.skipped, ({ reason }) => reason === "botFeed").length,
    flagged: review.length,
    mergedForCap: 0,
    folded: proposal.folds.length,
    skipped: proposal.skipped.length,
    probeQueued: probe.length,
  },
});

const channel = (sourceChannelId: string) => ({
  importId: IMPORT_ID,
  sourceChannelId,
  name: sourceChannelId.toLowerCase(),
});

const seed = (proposalStatus: "running" | "queued") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const general = yield* db.team.create({
      data: { name: "General", emoji: "💬", slug: "general", orgId: REINTERSECT_ORG_ID },
    });

    yield* db.chatImport.create({
      data: {
        id: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        source: "oauth",
        proposalStatus,
        groups: {
          create: [
            { id: "stale-group", name: "Stale", emoji: "🧹", position: 0 },
            {
              id: "kept-group",
              name: "Kept",
              emoji: "📌",
              position: 3,
              confirmed: true,
              teamId: BRUNO_TEAM_ID,
            },
          ],
        },
      },
    });
    yield* db.chatImportChannel.createMany({
      data: [
        { ...channel("C1"), isGeneral: true },
        {
          ...channel("C2"),
          groupId: "stale-group",
          decision: "skip",
          skipReason: "user",
          proposedReason: "Stale reason",
        },
        channel("C3"),
        channel("C4"),
        channel("C5"),
        channel("C6"),
        channel("C7"),
        { ...channel("C8"), groupId: "kept-group" },
      ],
    });

    return general;
  });

const firstProposal = groupingResult(
  {
    groups: [
      { name: "General", emoji: "💬", channelIds: ["C1"], reason: "", isGeneral: true },
      {
        name: "Incidents",
        emoji: "🚨",
        channelIds: ["C2", "C3"],
        reason: "Both channels track incidents.",
        isGeneral: false,
      },
      { name: "Engineering", emoji: "🛠️", channelIds: ["C4"], reason: "", isGeneral: false },
    ],
    folds: [
      { channelId: "C5", groupIndex: 2, reason: "One API outage." },
      { channelId: "C3", groupIndex: 9, reason: "Points at a missing circle." },
    ],
    skipped: [
      { channelId: "C6", reason: "archived" },
      { channelId: "C7", reason: "inactive" },
    ],
  },
  { probe: ["C4", "C7"], review: ["C3", "C4"] },
);

const loadState = Effect.gen(function* () {
  const db = yield* PrismaService;

  const imported = yield* db.chatImport.findUniqueOrThrow({
    where: { id: IMPORT_ID },
    include: { private: true },
  });
  const groups = yield* db.chatImportGroup.findMany({
    where: { importId: IMPORT_ID },
    orderBy: { position: "asc" },
  });
  const channels = yield* db.chatImportChannel.findMany({
    where: { importId: IMPORT_ID },
    orderBy: { sourceChannelId: "asc" },
    include: { group: { select: { name: true } } },
  });

  return {
    imported,
    groups: Array.map(groups, (group) => ({
      name: group.name,
      position: group.position,
      confirmed: group.confirmed,
      isGeneral: group.isGeneral,
      teamId: group.teamId,
      reason: group.proposedReason,
    })),
    channels: Object.fromEntries(
      Array.map(channels, (row) => [
        row.sourceChannelId,
        {
          group: row.group?.name ?? null,
          decision: row.decision,
          skipReason: row.skipReason,
          reason: row.proposedReason,
          probed: row.activityProbeQueuedAt !== null,
          needsReview: row.needsReview,
        },
      ]),
    ),
  };
});

const probeQueue = Effect.gen(function* () {
  const db = yield* PrismaService;

  const queued = yield* db.chatImportChannel.findMany({
    where: { importId: IMPORT_ID, activityProbeQueuedAt: { not: null } },
    orderBy: { activityProbeQueuedAt: "asc" },
    select: { sourceChannelId: true, activityProbeQueuedAt: true },
  });

  return Array.map(queued, ({ sourceChannelId, activityProbeQueuedAt }) => ({
    sourceChannelId,
    queuedAtMs: activityProbeQueuedAt?.getTime() ?? 0,
  }));
});

const apply = (result: GroupingResult) =>
  applyProposal({
    importId: IMPORT_ID,
    organizationId: REINTERSECT_ORG_ID,
    request: 0,
    result,
    metadata,
  });

describe("applyProposal", () => {
  it.effect("writes groups, folds, skips and the probe queue in one swap", () =>
    Effect.gen(function* () {
      const general = yield* seed("running");

      const written = yield* apply(firstProposal);
      const { imported, groups, channels } = yield* loadState;
      const queue = yield* probeQueue;

      expect(written).toBe(true);
      expect(Array.map(queue, ({ sourceChannelId }) => sourceChannelId)).toEqual(["C4", "C7"]);
      expect(
        Array.map(queue, ({ queuedAtMs }) => queuedAtMs - (queue[0]?.queuedAtMs ?? 0)),
      ).toEqual([0, 1]);
      expect(groups).toEqual([
        {
          name: "Kept",
          position: 3,
          confirmed: true,
          isGeneral: false,
          teamId: BRUNO_TEAM_ID,
          reason: null,
        },
        {
          name: "General",
          position: 4,
          confirmed: false,
          isGeneral: true,
          teamId: general.id,
          reason: null,
        },
        {
          name: "Incidents",
          position: 5,
          confirmed: false,
          isGeneral: false,
          teamId: null,
          reason: "Both channels track incidents.",
        },
        {
          name: "Engineering",
          position: 6,
          confirmed: false,
          isGeneral: false,
          teamId: null,
          reason: null,
        },
      ]);
      expect(channels).toEqual({
        C1: {
          group: "General",
          decision: "keep",
          skipReason: null,
          reason: null,
          probed: false,
          needsReview: false,
        },
        C2: {
          group: "Incidents",
          decision: "merge",
          skipReason: null,
          reason: "Both channels track incidents.",
          probed: false,
          needsReview: false,
        },
        C3: {
          group: "Incidents",
          decision: "merge",
          skipReason: null,
          reason: "Both channels track incidents.",
          probed: false,
          needsReview: true,
        },
        C4: {
          group: "Engineering",
          decision: "keep",
          skipReason: null,
          reason: null,
          probed: true,
          needsReview: true,
        },
        C5: {
          group: "Engineering",
          decision: "fold",
          skipReason: null,
          reason: "One API outage.",
          probed: false,
          needsReview: false,
        },
        C6: {
          group: null,
          decision: "skip",
          skipReason: "archived",
          reason: null,
          probed: false,
          needsReview: false,
        },
        C7: {
          group: null,
          decision: "skip",
          skipReason: "inactive",
          reason: null,
          probed: true,
          needsReview: false,
        },
        C8: {
          group: "Kept",
          decision: "keep",
          skipReason: null,
          reason: null,
          probed: false,
          needsReview: false,
        },
      });
      expect(imported).toMatchObject({ proposalStatus: "completed", probeStatus: "queued" });
      expect(imported.private).toMatchObject({
        proposalModel: "openai/gpt-6-luna",
        proposalSource: "pipeline",
        proposalCostUsd: 0.021,
        proposalPromptVersion: "grouping-v1",
        proposalRequestCount: 1,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("queues the probe for a channel left in Slack as a feed ahead of placed ones", () =>
    Effect.gen(function* () {
      yield* seed("running");

      const written = yield* apply(
        groupingResult(
          {
            groups: [
              { name: "General", emoji: "💬", channelIds: ["C1"], reason: "", isGeneral: true },
              { name: "Engineering", emoji: "🛠️", channelIds: ["C4"], reason: "", isGeneral: false },
            ],
            folds: [],
            skipped: [{ channelId: "C5", reason: "botFeed" }],
          },
          { probe: ["C5", "C4"] },
        ),
      );
      const { imported, channels } = yield* loadState;
      const queue = yield* probeQueue;

      expect(written).toBe(true);
      expect(Array.map(queue, ({ sourceChannelId }) => sourceChannelId)).toEqual(["C5", "C4"]);
      expect(channels.C5).toMatchObject({
        group: null,
        decision: "skip",
        skipReason: "botFeed",
        probed: true,
      });
      expect(imported.probeStatus).toBe("queued");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("writes nothing when the proposal claim is lost", () =>
    Effect.gen(function* () {
      yield* seed("queued");

      const before = yield* loadState;
      const written = yield* apply(firstProposal);
      const after = yield* loadState;

      expect(written).toBe(false);
      expect(after.groups).toEqual(before.groups);
      expect(after.channels).toEqual(before.channels);
      expect(after.imported).toMatchObject({ proposalStatus: "queued", probeStatus: "idle" });
      expect(after.imported.private).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a higher request count and leaves the probe idle when nothing awaits it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("running");
      yield* db.chatImportPrivate.create({
        data: { importId: IMPORT_ID, proposalRequestCount: 3 },
      });

      const written = yield* apply({ ...firstProposal, probeChannelIds: [] });
      const { imported } = yield* loadState;

      expect(written).toBe(true);
      expect(imported).toMatchObject({ proposalStatus: "completed", probeStatus: "idle" });
      expect(imported.private?.proposalRequestCount).toBe(3);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("replaces unconfirmed groups and drops unprobed stale probes when applied again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const probedAt = new Date("2026-09-24T12:00:00.000Z");

      yield* seed("running");
      yield* apply(firstProposal);
      yield* db.chatImportChannel.updateMany({
        where: { importId: IMPORT_ID, sourceChannelId: "C4" },
        data: { activityProbedAt: probedAt, recentMessageCount: 0 },
      });
      yield* db.chatImportGroup.updateMany({
        where: { importId: IMPORT_ID, name: "Incidents" },
        data: { confirmed: true },
      });
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { proposalStatus: "running" },
      });

      const written = yield* apply(
        groupingResult(
          {
            groups: [
              { name: "General", emoji: "💬", channelIds: ["C1"], reason: "", isGeneral: true },
              {
                name: "Everything",
                emoji: "🌍",
                channelIds: ["C2", "C3", "C4", "C5"],
                reason: "One team.",
                isGeneral: false,
              },
            ],
            folds: [],
            skipped: [
              { channelId: "C6", reason: "archived" },
              { channelId: "C7", reason: "botFeed" },
            ],
          },
          { probe: [], review: ["C5"] },
        ),
      );
      const { groups, channels } = yield* loadState;
      const probedChannel = yield* db.chatImportChannel.findUniqueOrThrow({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: "C4" } },
      });

      expect(written).toBe(true);
      expect(probedChannel).toMatchObject({ activityProbedAt: probedAt, recentMessageCount: 0 });
      expect(
        Array.map(groups, ({ name, position, confirmed }) => [name, position, confirmed]),
      ).toEqual([
        ["Kept", 3, true],
        ["Incidents", 5, true],
        ["General", 6, false],
        ["Everything", 7, false],
      ]);
      expect(channels).toMatchObject({
        C2: { group: "Everything", decision: "merge", reason: "One team.", probed: false },
        C3: { group: "Everything", needsReview: false },
        C4: { group: "Everything", decision: "merge", probed: true, needsReview: false },
        C5: { group: "Everything", decision: "merge", skipReason: null, needsReview: true },
        C7: { group: null, decision: "skip", skipReason: "botFeed", probed: false },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("applies a large proposal with a constant number of statements", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const ids = Array.makeBy(2000, (index) => `L${String(index).padStart(4, "0")}`);
      const idAt = (index: number) => ids[index] ?? "";

      yield* seed("running");
      yield* db.chatImportChannel.createMany({ data: Array.map(ids, channel) });

      const result = groupingResult(
        {
          groups: Array.makeBy(300, (group) => ({
            name: `Circle ${group}`,
            emoji: "💬",
            channelIds: Array.makeBy(5, (offset) => idAt(group * 5 + offset)),
            reason: group % 2 === 0 ? `Reason ${group}` : "",
            isGeneral: false,
          })),
          folds: Array.makeBy(300, (fold) => ({
            channelId: idAt(1500 + fold),
            groupIndex: fold,
            reason: `Fold ${fold}`,
          })),
          skipped: Array.makeBy(200, (skip) => ({
            channelId: idAt(1800 + skip),
            reason: skip % 2 === 0 ? ("inactive" as const) : ("botFeed" as const),
          })),
        },
        {
          probe: Array.reverse(Array.filter(ids, (_, index) => index % 10 === 0)),
          review: Array.filter(ids, (_, index) => index % 7 === 0),
        },
      );

      recorder.operations.length = 0;

      const written = yield* apply(result);
      const operations = [...recorder.operations];
      const decisions = yield* db.chatImportChannel.groupBy({
        by: ["decision"],
        where: { importId: IMPORT_ID, sourceChannelId: { startsWith: "L" } },
        _count: { _all: true },
        orderBy: { decision: "asc" },
      });
      const queue = yield* probeQueue;
      const groups = yield* db.chatImportGroup.count({
        where: { importId: IMPORT_ID, confirmed: false },
      });
      const flagged = yield* db.chatImportChannel.count({
        where: { importId: IMPORT_ID, sourceChannelId: { startsWith: "L" }, needsReview: true },
      });
      const lastFold = yield* db.chatImportChannel.findUniqueOrThrow({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: idAt(1799) } },
        include: { group: { select: { name: true } } },
      });

      expect(written).toBe(true);
      expect(operations).toEqual([
        "findFirst",
        "updateMany",
        "aggregate",
        "deleteMany",
        "createMany",
        "$executeRaw",
        "upsert",
        "updateMany",
        "updateMany",
      ]);
      expect(Array.map(decisions, ({ decision, _count }) => [decision, _count._all])).toEqual([
        ["merge", 1500],
        ["skip", 200],
        ["fold", 300],
      ]);
      expect(Array.map(queue, ({ sourceChannelId }) => sourceChannelId)).toEqual(
        result.probeChannelIds,
      );
      expect(groups).toBe(300);
      expect(flagged).toBe(result.reviewChannelIds.length);
      expect(lastFold).toMatchObject({
        decision: "fold",
        proposedReason: "Fold 299",
        group: { name: "Circle 299" },
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
