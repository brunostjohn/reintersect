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
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, fabiaContext, runMutator } from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { slackImportClientMutators } from "#mutations/slackImport";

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

const confirmArgs = ({ importId, proposedGroupId, channelIds }: SeededImport) => ({
  importId,
  createdAt: Date.UTC(2026, 8, 24),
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
      target: {
        _tag: "create" as const,
        teamId: createId(),
        teamMemberId: createId(),
        slug: "launch",
        visibility: "public" as const,
      },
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

describe("[zero.client] slackImport.confirmCircles", () => {
  it.effect(
    "confirms groups, creates circles and records channel decisions",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [company, launch] = args.groups;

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
          groups.map(({ id, name, position, confirmed, teamId }) => ({
            id,
            name,
            position,
            confirmed,
            teamId,
          })),
        ).toStrictEqual([
          {
            id: company?.groupId,
            name: "Company",
            position: 0,
            confirmed: true,
            teamId: ALL_HANDS_TEAM_ID,
          },
          {
            id: launch?.groupId,
            name: "Launch",
            position: 1,
            confirmed: true,
            teamId: launch?.target.teamId,
          },
        ]);

        const circle = yield* db.team
          .findFirst({ where: { id: launch?.target.teamId }, include: { teamMembers: true } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(circle.slug).toBe("launch");
        expect(circle.visibility).toBe("public");
        expect(circle.teamMembers.length).toBeGreaterThan(1);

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

        expect(slackImport.circlesConfirmedAt?.getTime()).toBe(args.createdAt);
        expect(slackImport.wizardStep).toBe("people");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "suffixes a create slug that a workspace circle already uses",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [, launch] = args.groups;

        yield* db.team.create({
          data: {
            name: "Launch",
            slug: "launch",
            emoji: "🚀",
            visibility: "public",
            orgId: REINTERSECT_ORG_ID,
          },
        });

        const result = yield* runMutator(slackImportClientMutators.confirmCircles, {
          args,
          ctx: austinContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const circle = yield* db.team
          .findFirst({ where: { id: launch?.target.teamId } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(circle.slug).toBe("launch-2");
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
            groups: [
              {
                groupId: seeded.proposedGroupId,
                name: "Company",
                emoji: "👋",
                channelIds: [
                  seeded.channelIds.general,
                  seeded.channelIds.design,
                  seeded.channelIds.launch,
                ] as const,
                target: { _tag: "existing" as const, teamId: foreignTeam.id },
              },
            ],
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
});
