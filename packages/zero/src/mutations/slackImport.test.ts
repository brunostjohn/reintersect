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
  provenInactive,
  SLACK_IMPORT_GROUPS_MAX,
  slackImportClientMutators,
} from "#mutations/slackImport";

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;
  const slackImport = yield* db.slackImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      source: "oauth",
      wizardStep: "circles",
    },
  });
  const proposed = yield* db.slackImportGroup.create({
    data: { importId: slackImport.id, name: "Proposed", emoji: "🌱", position: 0 },
  });
  const stale = yield* db.slackImportGroup.create({
    data: { importId: slackImport.id, name: "Stale", emoji: "🍂", position: 1 },
  });
  const channel = (slackChannelId: string, name: string) =>
    db.slackImportChannel.create({
      data: { importId: slackImport.id, slackChannelId, name, groupId: stale.id },
    });
  const general = yield* channel("C1", "general");
  const design = yield* channel("C2", "design");
  const launch = yield* channel("C3", "launch");
  const random = yield* channel("C4", "random");
  const alerts = yield* db.slackImportChannel.create({
    data: {
      importId: slackImport.id,
      slackChannelId: "C5",
      name: "alerts",
      decision: "skip",
      skipReason: "botFeed",
    },
  });

  return {
    importId: slackImport.id,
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

  yield* db.slackImportChannel.update({
    where: { id: seeded.channelIds.general },
    data: { isGeneral: true },
  });

  const incident = yield* db.slackImportChannel.create({
    data: {
      importId: seeded.importId,
      slackChannelId: "C6",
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

  const slackImport = yield* db.slackImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      source: "oauth",
      wizardStep: "circles",
    },
  });
  const groups = Array.makeBy(SLACK_IMPORT_GROUPS_MAX, (position) => ({
    groupId: createId(),
    position,
    channelIds: Array.makeBy(Math.ceil((SCALE_CHANNELS - position) / SLACK_IMPORT_GROUPS_MAX), () =>
      createId(),
    ),
  }));

  yield* db.slackImportGroup.createMany({
    data: Array.map(groups, ({ groupId, position }) => ({
      id: groupId,
      importId: slackImport.id,
      name: `Proposed ${position}`,
      emoji: "🌱",
      position,
    })),
  });
  yield* db.slackImportChannel.createMany({
    data: Array.flatMap(groups, ({ groupId, position, channelIds }) =>
      Array.map(channelIds, (id, index) => ({
        id,
        importId: slackImport.id,
        slackChannelId: `C${position}x${index}`,
        name: `channel-${position}-${index}`,
        groupId,
      })),
    ),
  });

  return { importId: slackImport.id, groups };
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
      target: { _tag: "existing" as const, teamId: ALL_HANDS_TEAM_ID },
    },
    {
      groupId: createId(),
      name: "Launch",
      emoji: "🚀",
      channelIds: [channelIds.launch] as const,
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
      db.slackImportChannel.create({
        data: { importId: seeded.importId, slackChannelId: `E_${name}`, name, ...data },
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
    db.slackImportChannel.update({
      where: { id },
      data: { sharedWithTeamIds: ["TPARTNER"], reconnectAfterImport },
    }),
  );
});

const reconnectFlags = Effect.fn("test.reconnectFlags")(function* (importId: string) {
  const db = yield* PrismaService;

  const channels = yield* db.slackImportChannel.findMany({
    where: { importId },
    orderBy: { slackChannelId: "asc" },
    select: { name: true, reconnectAfterImport: true },
  });
  const { wizardStep } = yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } });

  return { wizardStep, channels };
});

describe("[zero.client] slackImport.confirmCircles partners", () => {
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

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args: {
            ...args,
            groups: [
              ...args.groups,
              {
                groupId: createId(),
                name: "Random",
                emoji: "🎲",
                channelIds: [channelIds.random] as const,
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

        yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        yield* runMutator(slackImportClientMutators.confirmCircles, {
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

describe("[zero.client] slackImport.confirmCircles", () => {
  it.effect(
    "records groups, create targets and channel decisions without creating circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [company, launch] = args.groups;
        const workspaceCircles = yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID } });

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args,
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const groups = yield* db.slackImportGroup.findMany({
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

        const channels = yield* db.slackImportChannel.findMany({
          where: { importId: seeded.importId },
          orderBy: { slackChannelId: "asc" },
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

        const slackImport = yield* db.slackImport
          .findFirst({ where: { id: seeded.importId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(slackImport).toMatchObject({
          circlesConfirmedByMemberId: AUSTIN_MEMBER_ID,
          circlesStatus: "queued",
          wizardStep: "people",
        });
        expect(slackImport.circlesConfirmedAt?.getTime()).toBe(args.createdAt);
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

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args: {
            ...args,
            skippedChannelIds: [...args.skippedChannelIds, ...Record.values(seeded.evidence)],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const skipped = yield* db.slackImportChannel.findMany({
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

        yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        const skipped = yield* db.slackImportChannel.findMany({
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

        yield* db.slackImportChannel.update({
          where: { id: seeded.channelIds.design },
          data: { needsReview: true },
        });

        const confirmed = yield* runTransaction(
          slackImportClientMutators.confirmCircles.effect({ args, ctx: austinContext }),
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
          yield* db.slackImportGroup.findUnique({ where: { id: seeded.staleGroupId } }),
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

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        const groups = yield* db.slackImportGroup.findMany({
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
    "rejects ordinary members",
    Effect.fn(
      function* () {
        const seeded = yield* seedImport;

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        const missing = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args: { ...args, skippedChannelIds: [] },
          ctx: austinContext,
        }).pipe(Effect.exit);
        const duplicated = yield* runMutator(slackImportClientMutators.confirmCircles, {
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
            name: "Elsewhere",
            slug: "elsewhere",
            emoji: "🛰️",
            visibility: "public",
            orgId: SANDBOX_ORG_ID,
          },
        });
        const foreign = yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        yield* db.slackImport.update({
          where: { id: seeded.importId },
          data: { circlesConfirmedAt: new Date() },
        });

        const repeated = yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args,
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const channels = yield* db.slackImportChannel.findMany({
          where: { id: { in: [seeded.channelIds.launch, seeded.incidentChannelId] } },
          orderBy: { slackChannelId: "asc" },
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

        const missing = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args: { ...args, folds: [] },
          ctx: austinContext,
        }).pipe(Effect.exit);
        const alsoSkipped = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args: {
            ...args,
            skippedChannelIds: [...args.skippedChannelIds, seeded.incidentChannelId],
          },
          ctx: austinContext,
        }).pipe(Effect.exit);
        const foldedTwice = yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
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

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args: {
            importId,
            createdAt: Date.UTC(2026, 8, 24),
            groups: Array.map(groups, ({ groupId, position, channelIds }) => ({
              groupId,
              name: `Circle ${position}`,
              emoji: "🧭",
              channelIds,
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
        expect(yield* db.slackImportChannel.count({ where: { importId, decision: "merge" } })).toBe(
          SCALE_CHANNELS,
        );
        expect(
          yield* db.slackImportGroup.count({
            where: { importId, confirmed: true, createSlug: { not: null } },
          }),
        ).toBe(SLACK_IMPORT_GROUPS_MAX - 1);
        expect(yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID } })).toBe(
          workspaceCircles,
        );
        expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
          circlesStatus: "queued",
          circlesConfirmedByMemberId: AUSTIN_MEMBER_ID,
        });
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
