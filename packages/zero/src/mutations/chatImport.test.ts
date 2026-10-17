import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Exit, Option, Order, Record } from "effect";
import { createAllDbsLayer, fabiaContext, runMutator, runTransaction } from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import {
  CHAT_IMPORT_GROUPS_MAX,
  type ConfirmSlackCirclesArgsSchema,
  chatImportClientMutators,
  provenInactive,
} from "#mutations/chatImport";

type ConfirmCirclesArgs = typeof ConfirmSlackCirclesArgsSchema.Type;

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;
  const chatImport = yield* db.chatImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "oauth",
      wizardStep: "circles",
    },
  });
  const proposed = yield* db.chatImportGroup.create({
    data: { importId: chatImport.id, name: "Proposed", emoji: "🌱", position: 0 },
  });
  const stale = yield* db.chatImportGroup.create({
    data: { importId: chatImport.id, name: "Stale", emoji: "🍂", position: 1 },
  });
  const channel = (sourceChannelId: string, name: string) =>
    db.chatImportChannel.create({
      data: { importId: chatImport.id, sourceChannelId, name, groupId: stale.id },
    });
  const general = yield* channel("C1", "general");
  const design = yield* channel("C2", "design");
  const launch = yield* channel("C3", "launch");
  const random = yield* channel("C4", "random");
  const alerts = yield* db.chatImportChannel.create({
    data: {
      importId: chatImport.id,
      sourceChannelId: "C5",
      name: "alerts",
      decision: "skip",
      skipReason: "botFeed",
    },
  });

  return {
    importId: chatImport.id,
    proposedGroupId: proposed.id,
    staleGroupId: stale.id,
    channelIds: {
      general: general.id,
      design: design.id,
      launch: launch.id,
      random: random.id,
      alerts: alerts.id,
    },
  };
});

type SeededImport = Effect.Effect.Success<typeof seedImport>;

const seedFoldImport = Effect.gen(function* () {
  const db = yield* PrismaService;
  const seeded = yield* seedImport;

  yield* db.chatImportChannel.update({
    where: { id: seeded.channelIds.general },
    data: { isGeneral: true },
  });

  const incident = yield* db.chatImportChannel.create({
    data: {
      importId: seeded.importId,
      sourceChannelId: "C6",
      name: "incident-42",
      isArchived: true,
      decision: "fold",
      groupId: seeded.proposedGroupId,
    },
  });

  return { ...seeded, incidentChannelId: incident.id };
});

const SCALE_CHANNELS = 905;

const seedScaleImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "oauth",
      wizardStep: "circles",
    },
  });
  const groups = Array.makeBy(CHAT_IMPORT_GROUPS_MAX, (position) => ({
    groupId: createId(),
    position,
    channelIds: Array.makeBy(Math.ceil((SCALE_CHANNELS - position) / CHAT_IMPORT_GROUPS_MAX), () =>
      createId(),
    ),
  }));

  yield* db.chatImportGroup.createMany({
    data: Array.map(groups, ({ groupId, position }) => ({
      id: groupId,
      importId: chatImport.id,
      name: `Proposed ${position}`,
      emoji: "🌱",
      position,
    })),
  });
  yield* db.chatImportChannel.createMany({
    data: Array.flatMap(groups, ({ groupId, position, channelIds }) =>
      Array.map(channelIds, (id, index) => ({
        id,
        importId: chatImport.id,
        sourceChannelId: `C${position}x${index}`,
        name: `channel-${position}-${index}`,
        groupId,
      })),
    ),
  });

  return { importId: chatImport.id, groups };
});

const CONFIRMED_AT = Date.UTC(2026, 8, 24);
const DAY_MS = 86_400_000;
const WINDOW_DAYS = 90;
const WINDOW_START = new Date(CONFIRMED_AT - WINDOW_DAYS * DAY_MS);
const BEFORE_WINDOW = new Date(CONFIRMED_AT - 120 * DAY_MS);
const INSIDE_WINDOW = new Date(CONFIRMED_AT - 30 * DAY_MS);

const confirmArgs = ({ importId, proposedGroupId, channelIds }: SeededImport) => ({
  importId,
  createdAt: CONFIRMED_AT,
  groups: [
    {
      groupId: proposedGroupId,
      name: "  Company  ",
      emoji: "👋",
      channelIds: [channelIds.general, channelIds.design] as const,
      widenedChannelIds: [],
      target: { _tag: "existing" as const, teamId: ALL_HANDS_TEAM_ID },
    },
    {
      groupId: createId(),
      name: "Launch",
      emoji: "🚀",
      channelIds: [channelIds.launch] as const,
      widenedChannelIds: [],
      target: { _tag: "create" as const, slug: "launch", visibility: "public" as const },
    },
  ],
  folds: [],
  skippedChannelIds: [channelIds.random, channelIds.alerts],
});

const foldArgs = (seeded: Effect.Effect.Success<typeof seedFoldImport>) => {
  const args = confirmArgs(seeded);
  const [, launch] = args.groups;

  return {
    ...args,
    folds: [{ channelId: seeded.incidentChannelId, groupId: launch?.groupId ?? "" }],
  };
};

const invalidFolds = (message: string) =>
  Exit.fail(new InvalidArgumentException({ message, argumentName: "folds" }));

const seedEvidenceImport = Effect.gen(function* () {
  const db = yield* PrismaService;
  const seeded = yield* seedImport;

  const evidence = {
    oldArchive: { decision: "skip", skipReason: "archived" },
    ghostTown: { decision: "skip", skipReason: "empty" },
    exportSilent: { groupId: seeded.staleGroupId, activeDaysInWindow: 0 },
    exportBusy: {
      groupId: seeded.staleGroupId,
      activeDaysInWindow: 4,
      recentMessageCount: 0,
      activityCoveredSince: BEFORE_WINDOW,
    },
    searchSilent: {
      groupId: seeded.staleGroupId,
      recentMessageCount: 0,
      activityCoveredSince: BEFORE_WINDOW,
    },
    searchEdge: {
      groupId: seeded.staleGroupId,
      recentMessageCount: 0,
      activityCoveredSince: WINDOW_START,
    },
    searchPartial: {
      groupId: seeded.staleGroupId,
      recentMessageCount: 0,
      activityCoveredSince: INSIDE_WINDOW,
    },
    searchBusy: {
      groupId: seeded.staleGroupId,
      recentMessageCount: 7,
      activityCoveredSince: BEFORE_WINDOW,
    },
    unswept: { groupId: seeded.staleGroupId, recentMessageCount: 0 },
    silentFeed: { decision: "skip", skipReason: "botFeed", activeDaysInWindow: 0 },
    provenFeed: {
      groupId: seeded.staleGroupId,
      recentMessageCount: 12,
      sampledMessageCount: 12,
      botMessageCount: 11,
      humanAuthorCount: 1,
      activityCoveredSince: BEFORE_WINDOW,
    },
    discussedAlerts: {
      groupId: seeded.staleGroupId,
      recentMessageCount: 12,
      sampledMessageCount: 12,
      botMessageCount: 6,
      humanAuthorCount: 3,
      activityCoveredSince: BEFORE_WINDOW,
    },
    revivedInactive: {
      decision: "skip",
      skipReason: "inactive",
      recentMessageCount: 2,
      activityCoveredSince: BEFORE_WINDOW,
    },
    disprovenFeed: {
      decision: "skip",
      skipReason: "botFeed",
      recentMessageCount: 12,
      sampledMessageCount: 12,
      botMessageCount: 2,
      humanAuthorCount: 3,
      activityCoveredSince: BEFORE_WINDOW,
    },
    unprovenFeed: { decision: "skip", skipReason: "botFeed" },
  } as const;
  const created = yield* Effect.all(
    Record.map(evidence, (data, name) =>
      db.chatImportChannel.create({
        data: { importId: seeded.importId, sourceChannelId: `E_${name}`, name, ...data },
      }),
    ),
  );

  return { ...seeded, evidence: Record.map(created, ({ id }) => id) };
});

interface SharedChannel {
  readonly id: string;
  readonly reconnectAfterImport: boolean;
}

const shareChannels = Effect.fn("test.shareChannels")(function* (
  channels: ReadonlyArray<SharedChannel>,
) {
  const db = yield* PrismaService;

  yield* Effect.forEach(channels, ({ id, reconnectAfterImport }) =>
    db.chatImportChannel.update({
      where: { id },
      data: { sharedWithTeamIds: ["TPARTNER"], reconnectAfterImport },
    }),
  );
});

const reconnectFlags = Effect.fn("test.reconnectFlags")(function* (importId: string) {
  const db = yield* PrismaService;

  const channels = yield* db.chatImportChannel.findMany({
    where: { importId },
    orderBy: { sourceChannelId: "asc" },
    select: { name: true, reconnectAfterImport: true },
  });
  const { wizardStep } = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });

  return { wizardStep, channels };
});

describe("[zero.client] chatImport.confirmCircles partners", () => {
  it.effect(
    "keeps Connect as the snapshot set it for shared channels alone in a new circle and moves to partners",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const { channelIds } = seeded;
        const args = confirmArgs(seeded);

        yield* shareChannels([
          { id: channelIds.design, reconnectAfterImport: true },
          { id: channelIds.launch, reconnectAfterImport: true },
          { id: channelIds.random, reconnectAfterImport: false },
        ]);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: [
              ...args.groups,
              {
                groupId: createId(),
                name: "Random",
                emoji: "🎲",
                channelIds: [channelIds.random] as const,
                widenedChannelIds: [],
                target: { _tag: "create" as const, slug: "random", visibility: "public" as const },
              },
            ],
            skippedChannelIds: [channelIds.alerts],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* reconnectFlags(seeded.importId)).toStrictEqual({
          wizardStep: "partners",
          channels: [
            { name: "general", reconnectAfterImport: false },
            { name: "design", reconnectAfterImport: false },
            { name: "launch", reconnectAfterImport: true },
            { name: "random", reconnectAfterImport: false },
            { name: "alerts", reconnectAfterImport: false },
          ],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "turns Connect off for a shared channel merged with another and skips partners",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const { channelIds } = seeded;
        const args = confirmArgs(seeded);

        yield* shareChannels([
          { id: channelIds.launch, reconnectAfterImport: true },
          { id: channelIds.random, reconnectAfterImport: true },
        ]);

        yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.target._tag === "create"
                ? { ...group, channelIds: [channelIds.launch, channelIds.random] as const }
                : group,
            ),
            skippedChannelIds: [channelIds.alerts],
          },
          ctx: austinContext,
        });

        expect(yield* reconnectFlags(seeded.importId)).toStrictEqual({
          wizardStep: "people",
          channels: Array.map(["general", "design", "launch", "random", "alerts"], (name) => ({
            name,
            reconnectAfterImport: false,
          })),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "turns Connect off for a shared channel that another channel folds into",
    Effect.fn(
      function* () {
        const seeded = yield* seedFoldImport;

        yield* shareChannels([{ id: seeded.channelIds.launch, reconnectAfterImport: true }]);

        yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: foldArgs(seeded),
          ctx: austinContext,
        });

        expect(yield* reconnectFlags(seeded.importId)).toMatchObject({
          wizardStep: "people",
          channels: expect.arrayContaining([{ name: "launch", reconnectAfterImport: false }]),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "turns Connect off for a shared channel moved alone into an existing circle or skipped",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const { channelIds } = seeded;
        const args = confirmArgs(seeded);

        yield* shareChannels([
          { id: channelIds.launch, reconnectAfterImport: true },
          { id: channelIds.random, reconnectAfterImport: true },
        ]);

        yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) => ({
              ...group,
              target: { _tag: "existing" as const, teamId: ALL_HANDS_TEAM_ID },
            })),
          },
          ctx: austinContext,
        });

        expect(yield* reconnectFlags(seeded.importId)).toMatchObject({
          wizardStep: "people",
          channels: expect.arrayContaining([
            { name: "launch", reconnectAfterImport: false },
            { name: "random", reconnectAfterImport: false },
          ]),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] chatImport.confirmCircles", () => {
  it.effect(
    "records groups, create targets and channel decisions without creating circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [company, launch] = args.groups;
        const workspaceCircles = yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID } });

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args,
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const groups = yield* db.chatImportGroup.findMany({
          where: { importId: seeded.importId },
          orderBy: { position: "asc" },
        });

        expect(
          groups.map(({ id, name, position, confirmed, teamId, createSlug, createVisibility }) => ({
            id,
            name,
            position,
            confirmed,
            teamId,
            createSlug,
            createVisibility,
          })),
        ).toStrictEqual([
          {
            id: company?.groupId,
            name: "Company",
            position: 0,
            confirmed: true,
            teamId: ALL_HANDS_TEAM_ID,
            createSlug: null,
            createVisibility: null,
          },
          {
            id: launch?.groupId,
            name: "Launch",
            position: 1,
            confirmed: true,
            teamId: null,
            createSlug: "launch",
            createVisibility: "public",
          },
        ]);
        expect(yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID } })).toBe(
          workspaceCircles,
        );
        expect(yield* db.team.findFirst({ where: { slug: "launch" } })).toBeNull();

        const channels = yield* db.chatImportChannel.findMany({
          where: { importId: seeded.importId },
          orderBy: { sourceChannelId: "asc" },
        });

        expect(
          channels.map(({ groupId, decision, skipReason }) => ({ groupId, decision, skipReason })),
        ).toStrictEqual([
          { groupId: company?.groupId, decision: "merge", skipReason: null },
          { groupId: company?.groupId, decision: "merge", skipReason: null },
          { groupId: launch?.groupId, decision: "keep", skipReason: null },
          { groupId: null, decision: "skip", skipReason: "user" },
          { groupId: null, decision: "skip", skipReason: "botFeed" },
        ]);

        const chatImport = yield* db.chatImport
          .findFirst({ where: { id: seeded.importId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(chatImport).toMatchObject({
          circlesConfirmedByMemberId: AUSTIN_MEMBER_ID,
          circlesStatus: "queued",
          wizardStep: "people",
        });
        expect(chatImport.circlesConfirmedAt?.getTime()).toBe(args.createdAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "derives each skipped channel's reason from the proposal and the activity evidence",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedEvidenceImport;
        const args = confirmArgs(seeded);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            skippedChannelIds: [...args.skippedChannelIds, ...Record.values(seeded.evidence)],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const skipped = yield* db.chatImportChannel.findMany({
          where: { importId: seeded.importId, decision: "skip" },
        });

        expect(
          Object.fromEntries(
            skipped.map(({ name, groupId, skipReason }) => [name, { groupId, skipReason }]),
          ),
        ).toStrictEqual({
          random: { groupId: null, skipReason: "user" },
          alerts: { groupId: null, skipReason: "botFeed" },
          oldArchive: { groupId: null, skipReason: "archived" },
          ghostTown: { groupId: null, skipReason: "empty" },
          exportSilent: { groupId: null, skipReason: "inactive" },
          exportBusy: { groupId: null, skipReason: "user" },
          searchSilent: { groupId: null, skipReason: "inactive" },
          searchEdge: { groupId: null, skipReason: "inactive" },
          searchPartial: { groupId: null, skipReason: "user" },
          searchBusy: { groupId: null, skipReason: "user" },
          unswept: { groupId: null, skipReason: "user" },
          silentFeed: { groupId: null, skipReason: "inactive" },
          provenFeed: { groupId: null, skipReason: "botFeed" },
          discussedAlerts: { groupId: null, skipReason: "user" },
          revivedInactive: { groupId: null, skipReason: "user" },
          disprovenFeed: { groupId: null, skipReason: "user" },
          unprovenFeed: { groupId: null, skipReason: "botFeed" },
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never records inactive for a skipped channel whose evidence shows activity or falls short of the window",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedEvidenceImport;
        const args = confirmArgs(seeded);
        const { exportBusy, searchPartial, searchBusy, unswept, revivedInactive } = seeded.evidence;
        const stillActive = [exportBusy, searchPartial, searchBusy, unswept, revivedInactive];

        yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.groupId === seeded.proposedGroupId
                ? {
                    ...group,
                    channelIds: Array.appendAll(
                      Array.make(seeded.channelIds.general, seeded.channelIds.design),
                      Array.difference(Record.values(seeded.evidence), stillActive),
                    ),
                  }
                : group,
            ),
            skippedChannelIds: [...args.skippedChannelIds, ...stillActive],
          },
          ctx: austinContext,
        });

        const skipped = yield* db.chatImportChannel.findMany({
          where: { importId: seeded.importId, decision: "skip" },
        });

        expect(
          Object.fromEntries(skipped.map(({ name, skipReason }) => [name, skipReason])),
        ).toStrictEqual({
          random: "user",
          alerts: "botFeed",
          exportBusy: "user",
          searchPartial: "user",
          searchBusy: "user",
          unswept: "user",
          revivedInactive: "user",
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns the proposal rows as they stood before the confirmation wrote over them",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);

        yield* db.chatImportChannel.update({
          where: { id: seeded.channelIds.design },
          data: { needsReview: true },
        });

        const confirmed = yield* runTransaction(
          chatImportClientMutators.confirmCircles.effect({ args, ctx: austinContext }),
        );

        expect(
          Object.fromEntries(
            confirmed.proposalChannels.map(({ name, groupId, decision, needsReview }) => [
              name,
              { groupId, decision, needsReview },
            ]),
          ),
        ).toStrictEqual({
          general: { groupId: seeded.staleGroupId, decision: "keep", needsReview: false },
          design: { groupId: seeded.staleGroupId, decision: "keep", needsReview: true },
          launch: { groupId: seeded.staleGroupId, decision: "keep", needsReview: false },
          random: { groupId: seeded.staleGroupId, decision: "keep", needsReview: false },
          alerts: { groupId: null, decision: "skip", needsReview: false },
        });
        expect(
          Array.sort(
            Array.map(confirmed.proposalGroups, ({ id }) => id),
            Order.string,
          ),
        ).toStrictEqual(Array.sort([seeded.proposedGroupId, seeded.staleGroupId], Order.string));
        expect(confirmed.skippedChannels).toStrictEqual([
          { id: seeded.channelIds.random, skipReason: "user" },
          { id: seeded.channelIds.alerts, skipReason: "botFeed" },
        ]);
        expect(
          yield* db.chatImportGroup.findUnique({ where: { id: seeded.staleGroupId } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets several groups target the same existing circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) => ({
              ...group,
              target: { _tag: "existing" as const, teamId: ALL_HANDS_TEAM_ID },
            })),
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const groups = yield* db.chatImportGroup.findMany({
          where: { importId: seeded.importId },
        });

        expect(groups.map(({ teamId }) => teamId)).toStrictEqual([
          ALL_HANDS_TEAM_ID,
          ALL_HANDS_TEAM_ID,
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves every chat column untouched while the import is in archive mode",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);

        yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) => ({ ...group, kind: "posts" as const })),
          },
          ctx: austinContext,
        });

        expect(
          yield* db.chatImportGroup.count({
            where: {
              importId: seeded.importId,
              OR: [{ kind: { not: null } }, { matchSource: { not: null } }],
            },
          }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "records each circle's kind in chat mode and never changes an existing circle's",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [company, launch] = args.groups;

        yield* db.chatImport.update({
          where: { id: seeded.importId },
          data: { historyMode: "chat" },
        });
        yield* db.chatImportGroup.update({
          where: { id: seeded.proposedGroupId },
          data: {
            kind: "posts",
            teamId: ALL_HANDS_TEAM_ID,
            matchSource: "name",
            matchFacts: { nameScore: 1, sharedMembers: 3, memberOverlap: 0.6 },
          },
        });

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.target._tag === "create" ? { ...group, kind: "posts" as const } : group,
            ),
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.chatImportGroup.findMany({
            where: { importId: seeded.importId },
            orderBy: { position: "asc" },
            select: { id: true, kind: true, matchSource: true, teamId: true },
          }),
        ).toStrictEqual([
          { id: company?.groupId, kind: "chat", matchSource: "name", teamId: ALL_HANDS_TEAM_ID },
          { id: launch?.groupId, kind: "posts", matchSource: null, teamId: null },
        ]);
        expect((yield* db.team.findUniqueOrThrow({ where: { id: ALL_HANDS_TEAM_ID } })).kind).toBe(
          "chat",
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "forgets the proposed match when the admin sends the history somewhere else",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [company, launch] = args.groups;

        yield* db.chatImport.update({
          where: { id: seeded.importId },
          data: { historyMode: "chat" },
        });
        yield* db.chatImportGroup.update({
          where: { id: seeded.proposedGroupId },
          data: { kind: "chat", teamId: ALL_HANDS_TEAM_ID, matchSource: "similar" },
        });
        yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: [
              {
                groupId: seeded.proposedGroupId,
                name: "Company",
                emoji: "👋",
                channelIds: [seeded.channelIds.general, seeded.channelIds.design] as const,
                widenedChannelIds: [],
                target: { _tag: "create" as const, slug: "company", visibility: "public" as const },
              },
              ...args.groups.slice(1),
            ],
          },
          ctx: austinContext,
        });

        expect(
          yield* db.chatImportGroup.findMany({
            where: { importId: seeded.importId },
            orderBy: { position: "asc" },
            select: { id: true, kind: true, matchSource: true, teamId: true, createSlug: true },
          }),
        ).toStrictEqual([
          {
            id: company?.groupId,
            kind: "chat",
            matchSource: null,
            teamId: null,
            createSlug: "company",
          },
          {
            id: launch?.groupId,
            kind: "chat",
            matchSource: null,
            teamId: null,
            createSlug: "launch",
          },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects ordinary members",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: confirmArgs(seeded),
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "Only Workspace admins can import from Slack." }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a channel that is missing or placed twice",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const invalid = Exit.fail(
          new InvalidArgumentException({
            message: "Every Slack channel needs exactly one place.",
            argumentName: "groups",
          }),
        );

        const missing = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: { ...args, skippedChannelIds: [] },
          ctx: austinContext,
        }).pipe(Effect.exit);
        const duplicated = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            skippedChannelIds: [seeded.channelIds.random, seeded.channelIds.general],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(missing).toStrictEqual(invalid);
        expect(duplicated).toStrictEqual(invalid);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a second confirmation and circles from another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const foreignTeam = yield* db.team.create({
          data: {
            head: { create: { createdAt: new Date() } },
            name: "Elsewhere",
            slug: "elsewhere",
            emoji: "🛰️",
            visibility: "public",
            orgId: SANDBOX_ORG_ID,
          },
        });
        const foreign = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.groupId === seeded.proposedGroupId
                ? group
                : { ...group, target: { _tag: "existing" as const, teamId: foreignTeam.id } },
            ),
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(foreign).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: "That Circle isn't in this Workspace." })),
        );

        yield* db.chatImport.update({
          where: { id: seeded.importId },
          data: { circlesConfirmedAt: new Date() },
        });

        const repeated = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args,
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(repeated).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "This import can't change its Circles anymore." }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a missing import",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: { ...confirmArgs(seeded), importId: createId() },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "That Slack import isn't in this Workspace." }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "folds a channel into a confirmed group without counting it toward merge",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedFoldImport;
        const args = foldArgs(seeded);
        const [, launch] = args.groups;

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args,
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const channels = yield* db.chatImportChannel.findMany({
          where: { id: { in: [seeded.channelIds.launch, seeded.incidentChannelId] } },
          orderBy: { sourceChannelId: "asc" },
        });

        expect(
          channels.map(({ name, groupId, decision, skipReason }) => ({
            name,
            groupId,
            decision,
            skipReason,
          })),
        ).toStrictEqual([
          { name: "launch", groupId: launch?.groupId, decision: "keep", skipReason: null },
          { name: "incident-42", groupId: launch?.groupId, decision: "fold", skipReason: null },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a folded channel that is missing or also placed elsewhere",
    Effect.fn(
      function* () {
        const seeded = yield* seedFoldImport;
        const args = foldArgs(seeded);
        const invalid = Exit.fail(
          new InvalidArgumentException({
            message: "Every Slack channel needs exactly one place.",
            argumentName: "groups",
          }),
        );

        const missing = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: { ...args, folds: [] },
          ctx: austinContext,
        }).pipe(Effect.exit);
        const alsoSkipped = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            skippedChannelIds: [...args.skippedChannelIds, seeded.incidentChannelId],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);
        const foldedTwice = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: { ...args, folds: [...args.folds, ...args.folds] },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(missing).toStrictEqual(invalid);
        expect(alsoSkipped).toStrictEqual(invalid);
        expect(foldedTwice).toStrictEqual(invalid);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a fold into a group that is not being confirmed",
    Effect.fn(
      function* () {
        const seeded = yield* seedFoldImport;
        const args = foldArgs(seeded);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            folds: [{ channelId: seeded.incidentChannelId, groupId: seeded.staleGroupId }],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          invalidFolds("A folded channel needs one of the confirmed Circles."),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never folds the general channel",
    Effect.fn(
      function* () {
        const seeded = yield* seedFoldImport;
        const args = foldArgs(seeded);
        const [, launch] = args.groups;

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.groupId === seeded.proposedGroupId
                ? {
                    ...group,
                    channelIds: [seeded.channelIds.design, seeded.incidentChannelId] as const,
                  }
                : group,
            ),
            folds: [{ channelId: seeded.channelIds.general, groupId: launch?.groupId ?? "" }],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          invalidFolds("The general channel can't fold into a conversation."),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "confirms 905 channels across 200 groups without creating circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const { importId, groups } = yield* seedScaleImport;
        const workspaceCircles = yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID } });

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            importId,
            createdAt: Date.UTC(2026, 8, 24),
            groups: Array.map(groups, ({ groupId, position, channelIds }) => ({
              groupId,
              name: `Circle ${position}`,
              emoji: "🧭",
              channelIds,
              widenedChannelIds: [],
              target:
                position === 0
                  ? { _tag: "existing" as const, teamId: ALL_HANDS_TEAM_ID }
                  : {
                      _tag: "create" as const,
                      slug: `circle-${position}`,
                      visibility: "private" as const,
                    },
            })),
            folds: [],
            skippedChannelIds: [],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* db.chatImportChannel.count({ where: { importId, decision: "merge" } })).toBe(
          SCALE_CHANNELS,
        );
        expect(
          yield* db.chatImportGroup.count({
            where: { importId, confirmed: true, createSlug: { not: null } },
          }),
        ).toBe(CHAT_IMPORT_GROUPS_MAX - 1);
        expect(yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID } })).toBe(
          workspaceCircles,
        );
        expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
          circlesStatus: "queued",
          circlesConfirmedByMemberId: AUSTIN_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const markPrivate = Effect.fn("test.markPrivate")(function* (ids: ReadonlyArray<string>) {
  const db = yield* PrismaService;

  yield* db.chatImportChannel.updateMany({
    where: { id: { in: [...ids] } },
    data: { isPrivate: true },
  });
});

const storedGroup = Effect.fn("test.storedGroup")(function* (groupId: string) {
  const db = yield* PrismaService;

  const { createVisibility, widenedChannelIds } = yield* db.chatImportGroup.findUniqueOrThrow({
    where: { id: groupId },
  });

  return { createVisibility, widenedChannelIds };
});

const seedPrivateThread = Effect.fn("test.seedPrivateThread")(function* (seeded: SeededImport) {
  const db = yield* PrismaService;

  const thread = yield* db.chatImportChannel.create({
    data: {
      importId: seeded.importId,
      sourceChannelId: "T1",
      name: "offsite-planning",
      kind: "privateThread",
      isPrivate: true,
      sourceParentId: "C3",
      memberSourceIds: ["U1", "U2"],
      decision: "skip",
      skipReason: "private",
    },
  });

  return thread.id;
});

describe("[zero.client] chatImport.confirmCircles privacy", () => {
  it.effect(
    "creates a group with a private channel as private when the widen confirm is missing",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [, launch] = args.groups;

        yield* markPrivate([seeded.channelIds.launch]);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args,
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* storedGroup(launch?.groupId ?? "")).toStrictEqual({
          createVisibility: "private",
          widenedChannelIds: [],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a group with a private channel public when the admin widens every private channel",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [, launch] = args.groups;

        yield* markPrivate([seeded.channelIds.launch]);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.groupId === launch?.groupId
                ? { ...group, widenedChannelIds: [seeded.channelIds.launch] }
                : group,
            ),
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* storedGroup(launch?.groupId ?? "")).toStrictEqual({
          createVisibility: "public",
          widenedChannelIds: [seeded.channelIds.launch],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a mixed group private when only some of its private channels are widened",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [, launch] = args.groups;
        const { launch: launchId, random } = seeded.channelIds;

        yield* markPrivate([launchId, random]);

        yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.groupId === launch?.groupId
                ? {
                    ...group,
                    channelIds: [launchId, random] as const,
                    widenedChannelIds: [launchId],
                  }
                : group,
            ),
            skippedChannelIds: [seeded.channelIds.alerts],
          },
          ctx: austinContext,
        });

        expect(yield* storedGroup(launch?.groupId ?? "")).toStrictEqual({
          createVisibility: "private",
          widenedChannelIds: [],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "counts a private channel folded into a public group as a private source",
    Effect.fn(
      function* () {
        const seeded = yield* seedFoldImport;
        const args = foldArgs(seeded);
        const [, launch] = args.groups;

        yield* markPrivate([seeded.incidentChannelId]);

        yield* runMutator(chatImportClientMutators.confirmCircles, { args, ctx: austinContext });

        expect(yield* storedGroup(launch?.groupId ?? "")).toStrictEqual({
          createVisibility: "private",
          widenedChannelIds: [],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects widening a channel that is not one of the group's private channels",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [, launch] = args.groups;

        yield* markPrivate([seeded.channelIds.random]);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.groupId === launch?.groupId
                ? { ...group, widenedChannelIds: [seeded.channelIds.random] }
                : group,
            ),
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "Only this Circle's private channels can be widened.",
              argumentName: "groups",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "rejects a private channel in an existing public circle unless the admin widens it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [company] = args.groups;

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { visibility: "public" } });
        yield* markPrivate([seeded.channelIds.design]);

        const unconfirmed = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args,
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(unconfirmed).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "A private channel can't join a public Circle unless you confirm it.",
            }),
          ),
        );

        const confirmed = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.groupId === company?.groupId
                ? { ...group, widenedChannelIds: [seeded.channelIds.design] }
                : group,
            ),
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(confirmed).toStrictEqual(Exit.succeed(undefined));
        expect(yield* storedGroup(company?.groupId ?? "")).toStrictEqual({
          createVisibility: null,
          widenedChannelIds: [seeded.channelIds.design],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a private channel join an existing private circle without a widen",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;

        yield* markPrivate([seeded.channelIds.design]);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: confirmArgs(seeded),
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a crafted confirm that puts an unwidened private channel in the General group",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [company] = args.groups;

        yield* db.chatImportGroup.update({
          where: { id: seeded.proposedGroupId },
          data: { isGeneral: true },
        });
        yield* markPrivate([seeded.channelIds.design]);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: args.groups.map((group) =>
              group.groupId === company?.groupId
                ? {
                    ...group,
                    target: {
                      _tag: "create" as const,
                      slug: "company",
                      visibility: "private" as const,
                    },
                  }
                : group,
            ),
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "The General Circle stays public and only takes channels everyone may read.",
              argumentName: "groups",
            }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves a private thread out by default with its private reason",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const threadId = yield* seedPrivateThread(seeded);

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: { ...args, skippedChannelIds: [...args.skippedChannelIds, threadId] },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(
          yield* db.chatImportChannel.findUniqueOrThrow({
            where: { id: threadId },
            select: { groupId: true, decision: true, skipReason: true },
          }),
        ).toStrictEqual({ groupId: null, decision: "skip", skipReason: "private" });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "brings an opted-in private thread over as its own private circle",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const threadId = yield* seedPrivateThread(seeded);
        const threadGroupId = createId();

        const result = yield* runMutator(chatImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: [
              ...args.groups,
              {
                groupId: threadGroupId,
                name: "Offsite planning",
                emoji: "🔒",
                channelIds: [threadId] as const,
                widenedChannelIds: [],
                target: {
                  _tag: "create" as const,
                  slug: "offsite-planning",
                  visibility: "public" as const,
                },
              },
            ],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* storedGroup(threadGroupId)).toStrictEqual({
          createVisibility: "private",
          widenedChannelIds: [],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never merges, folds, widens or targets an existing circle with a private thread",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [company, launch] = args.groups;
        const threadId = yield* seedPrivateThread(seeded);
        const threadGroup = {
          groupId: createId(),
          name: "Offsite planning",
          emoji: "🔒",
          channelIds: [threadId] as const,
          widenedChannelIds: [],
          target: {
            _tag: "create" as const,
            slug: "offsite-planning",
            visibility: "private" as const,
          },
        };
        const attempt = (overrides: Partial<ConfirmCirclesArgs>) =>
          runMutator(chatImportClientMutators.confirmCircles, {
            args: { ...args, ...overrides },
            ctx: austinContext,
          }).pipe(Effect.exit);
        const ownCircleOnly = Exit.fail(
          new InvalidArgumentException({
            message: "A private thread gets a private Circle of its own.",
            argumentName: "groups",
          }),
        );

        expect(
          yield* attempt({
            groups: args.groups.map((group) =>
              group.groupId === launch?.groupId
                ? { ...group, channelIds: [seeded.channelIds.launch, threadId] as const }
                : group,
            ),
          }),
        ).toStrictEqual(ownCircleOnly);
        expect(
          yield* attempt({
            groups: args.groups.map((group) =>
              group.groupId === company?.groupId
                ? { ...group, channelIds: [threadId] as const }
                : group,
            ),
            skippedChannelIds: [
              seeded.channelIds.general,
              seeded.channelIds.design,
              ...args.skippedChannelIds,
            ],
          }),
        ).toStrictEqual(ownCircleOnly);
        expect(
          yield* attempt({
            groups: [...args.groups, { ...threadGroup, widenedChannelIds: [threadId] }],
          }),
        ).toStrictEqual(ownCircleOnly);
        expect(
          yield* attempt({ folds: [{ channelId: threadId, groupId: launch?.groupId ?? "" }] }),
        ).toStrictEqual(invalidFolds("A private thread can't fold into a conversation."));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("provenInactive", () => {
  const activityWindow = { nowMs: CONFIRMED_AT, windowDays: WINDOW_DAYS };
  const noEvidence = {
    activeDaysInWindow: null,
    recentMessageCount: null,
    activityCoveredSince: null,
  };

  it("trusts a complete export window over search evidence", () => {
    expect(provenInactive({ ...noEvidence, activeDaysInWindow: 0 }, activityWindow)).toBe(true);
    expect(
      provenInactive(
        {
          activeDaysInWindow: 3,
          recentMessageCount: 0,
          activityCoveredSince: BEFORE_WINDOW.getTime(),
        },
        activityWindow,
      ),
    ).toBe(false);
  });

  it("needs search coverage that reaches the start of the window with no messages", () => {
    const silent = { ...noEvidence, recentMessageCount: 0 };

    expect(
      provenInactive({ ...silent, activityCoveredSince: BEFORE_WINDOW.getTime() }, activityWindow),
    ).toBe(true);
    expect(
      provenInactive({ ...silent, activityCoveredSince: WINDOW_START.getTime() }, activityWindow),
    ).toBe(true);
    expect(
      provenInactive(
        { ...silent, activityCoveredSince: WINDOW_START.getTime() + 1 },
        activityWindow,
      ),
    ).toBe(false);
    expect(provenInactive(silent, activityWindow)).toBe(false);
    expect(
      provenInactive(
        { ...noEvidence, recentMessageCount: 1, activityCoveredSince: BEFORE_WINDOW.getTime() },
        activityWindow,
      ),
    ).toBe(false);
    expect(
      provenInactive(
        { ...noEvidence, activityCoveredSince: BEFORE_WINDOW.getTime() },
        activityWindow,
      ),
    ).toBe(false);
    expect(provenInactive(noEvidence, activityWindow)).toBe(false);
  });
});
