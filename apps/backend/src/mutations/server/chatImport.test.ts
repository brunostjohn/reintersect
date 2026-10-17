import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Equal, Exit, Option, Record, Ref } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { CHAT_IMPORT_JOB_ATTEMPTS, CHAT_IMPORT_JOB_BACKOFF } from "#chatImport/jobOptions";
import { chatImportServerMutators } from "#mutations/server/chatImport";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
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
  const channels = yield* Effect.forEach(["eng", "eng-alerts", "general", "random"], (name) =>
    db.chatImportChannel.create({
      data: { importId: chatImport.id, sourceChannelId: `C_${name}`, name },
    }),
  );

  return { importId: chatImport.id, channelIds: channels.map(({ id }) => id) };
});

const confirmArgs = ({
  importId,
  channelIds,
}: {
  importId: string;
  channelIds: ReadonlyArray<string>;
}) => {
  const [eng = "", alerts = "", general = "", random = ""] = channelIds;

  return {
    importId,
    createdAt: Date.now(),
    groups: [
      {
        groupId: createId(),
        name: "Engineering",
        emoji: "🛠️",
        channelIds: Array.make(eng, alerts),
        widenedChannelIds: [],
        target: {
          _tag: "create" as const,
          slug: "slack-engineering",
          visibility: "public" as const,
        },
      },
      {
        groupId: createId(),
        name: "All Hands",
        emoji: "📣",
        channelIds: Array.make(general),
        widenedChannelIds: [],
        target: { _tag: "existing" as const, teamId: ALL_HANDS_TEAM_ID },
      },
    ],
    folds: [],
    skippedChannelIds: [random],
  };
};

const DAY_MS = 86_400_000;

const seedReviewedProposal = Effect.gen(function* () {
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
  const groupIds = {
    general: createId(),
    engineering: createId(),
    design: createId(),
    ops: createId(),
    misc: createId(),
  };
  const outsideWindow = new Date(Date.now() - 120 * DAY_MS);
  const probedAt = new Date();

  yield* db.chatImportGroup.createMany({
    data: Array.map(Record.toEntries(groupIds), ([name, id], position) => ({
      id,
      importId: chatImport.id,
      name,
      emoji: "🌱",
      position,
      isGeneral: id === groupIds.general,
    })),
  });

  const channels = {
    general: { groupId: groupIds.general, isGeneral: true },
    eng: { groupId: groupIds.engineering, decision: "merge", needsReview: true },
    engAlerts: { groupId: groupIds.engineering, decision: "merge" },
    design: { groupId: groupIds.design, decision: "merge" },
    designCrit: { groupId: groupIds.design, decision: "merge", needsReview: true },
    ops: { groupId: groupIds.ops },
    misc: { groupId: groupIds.misc, decision: "merge", needsReview: true },
    fading: {
      groupId: groupIds.misc,
      decision: "merge",
      recentMessageCount: 0,
      activityCoveredSince: outsideWindow,
      activityProbedAt: probedAt,
    },
    deployFeed: {
      groupId: groupIds.misc,
      decision: "merge",
      recentMessageCount: 12,
      sampledMessageCount: 12,
      botMessageCount: 12,
      humanAuthorCount: 0,
    },
    oldAlerts: { decision: "skip", skipReason: "botFeed" },
    dormant: {
      decision: "skip",
      skipReason: "inactive",
      recentMessageCount: 0,
      activityCoveredSince: outsideWindow,
      activityProbedAt: probedAt,
    },
    botNoise: { decision: "skip", skipReason: "botFeed" },
    busy: { decision: "skip", skipReason: "inactive", recentMessageCount: 4 },
  } as const;
  const created = yield* Effect.all(
    Record.map(channels, (data, key) =>
      db.chatImportChannel.create({
        data: {
          importId: chatImport.id,
          sourceChannelId: `C_${key}`,
          name: key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
          ...data,
        },
      }),
    ),
  );

  return {
    importId: chatImport.id,
    groupIds,
    channelIds: Record.map(created, ({ id }) => id),
  };
});

const createCirclesJobs = Effect.gen(function* () {
  const backgroundJobs = yield* BackgroundJobsTest;

  const jobs = yield* backgroundJobs.getScheduledJobs;

  return jobs.filter(({ jobId }) => jobId === "chat-import-create-circles");
});

const transactionProbedJobs = Effect.gen(function* () {
  const jobs = yield* BackgroundJobs;

  const scheduledInTransaction = yield* Ref.make(Array.empty<boolean>());
  const scheduleProbed: typeof jobs.scheduleJob = (...args) =>
    Effect.serviceOption(TransactionService).pipe(
      Effect.flatMap((tx) => Ref.update(scheduledInTransaction, Array.append(Option.isSome(tx)))),
      Effect.andThen(jobs.scheduleJob(...args)),
    );
  const probed = Object.assign(scheduleProbed, jobs);

  return { probed, scheduledInTransaction };
});

describe("[zero.server] chatImport.confirmCircles", () => {
  it.effect(
    "records the choices, schedules circle creation after commit and captures the confirmation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const { probed, scheduledInTransaction } = yield* transactionProbedJobs;
        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [engineering, allHands] = args.groups;

        const result = yield* runMutator(chatImportServerMutators.confirmCircles, {
          args,
          ctx: brunoContext,
        }).pipe(Effect.provideService(BackgroundJobs, probed), Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);
        expect(yield* db.team.findFirst({ where: { slug: "slack-engineering" } })).toBeNull();

        const groups = yield* db.chatImportGroup.findMany({
          where: { importId: seeded.importId },
          orderBy: { position: "asc" },
        });

        expect(groups).toMatchObject([
          {
            id: engineering?.groupId,
            confirmed: true,
            teamId: null,
            createSlug: "slack-engineering",
            createVisibility: "public",
            position: 0,
          },
          {
            id: allHands?.groupId,
            confirmed: true,
            teamId: ALL_HANDS_TEAM_ID,
            createSlug: null,
            createVisibility: null,
            position: 1,
          },
        ]);

        const channels = yield* db.chatImportChannel.findMany({
          where: { importId: seeded.importId },
          orderBy: { name: "asc" },
        });

        expect(channels.map(({ name, decision }) => [name, decision])).toStrictEqual([
          ["eng", "merge"],
          ["eng-alerts", "merge"],
          ["general", "keep"],
          ["random", "skip"],
        ]);
        expect(
          yield* db.chatImport.findUniqueOrThrow({ where: { id: seeded.importId } }),
        ).toMatchObject({
          wizardStep: "people",
          circlesStatus: "queued",
          circlesConfirmedByMemberId: BRUNO_MEMBER_ID,
        });
        expect(yield* createCirclesJobs).toStrictEqual([
          {
            jobId: "chat-import-create-circles",
            payload: { importId: seeded.importId },
            idempotencyKey: `${seeded.importId}-circles`,
            options: { attempts: CHAT_IMPORT_JOB_ATTEMPTS, backoff: CHAT_IMPORT_JOB_BACKOFF },
          },
        ]);
        expect(yield* Ref.get(scheduledInTransaction)).toStrictEqual([false]);

        const captures = yield* posthog.getCapturedEvents;
        const confirmed = captures.filter(({ event }) => event === "import_circles_confirmed");

        expect(confirmed).toHaveLength(1);
        expect(confirmed[0]?.properties).toMatchObject({
          import_id: seeded.importId,
          provider: "slack",
          kept: 1,
          merged: 2,
          skipped: 1,
          folded: 0,
          circles_to_create: 1,
          skipped_inactive: 0,
          suggestions_accepted: 0,
          probed: 0,
          worth_a_look_shown: 0,
          worth_a_look_moved: 0,
          worth_a_look_kept: 0,
          merges: 0,
          circles_created_from_selection: 2,
          brought_back: 0,
          private_channels: 0,
          private_channels_widened: 0,
          circles_widened: 0,
          private_threads: 0,
          private_threads_included: 0,
        });
        expect(confirmed[0]?.uuid).toEqual(expect.any(String));
        expect(captures.some(({ event }) => event === "circle_created")).toBe(false);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "captures the widened private channels and the private threads brought over",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [engineering] = args.groups;
        const [, alerts = ""] = seeded.channelIds;
        const thread = yield* db.chatImportChannel.create({
          data: {
            importId: seeded.importId,
            sourceChannelId: "T_offsite",
            name: "offsite",
            kind: "privateThread",
            isPrivate: true,
            sourceParentId: "C_eng",
            decision: "skip",
            skipReason: "private",
          },
        });

        yield* db.chatImportChannel.update({ where: { id: alerts }, data: { isPrivate: true } });

        const result = yield* runMutator(chatImportServerMutators.confirmCircles, {
          args: {
            ...args,
            groups: [
              ...args.groups.map((group) =>
                group.groupId === engineering?.groupId
                  ? { ...group, widenedChannelIds: [alerts] }
                  : group,
              ),
              {
                groupId: createId(),
                name: "Offsite",
                emoji: "🔒",
                channelIds: Array.make(thread.id),
                widenedChannelIds: [],
                target: {
                  _tag: "create" as const,
                  slug: "slack-offsite",
                  visibility: "private" as const,
                },
              },
            ],
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);

        const captures = yield* posthog.getCapturedEvents;
        const confirmed = captures.filter(({ event }) => event === "import_circles_confirmed");

        expect(confirmed[0]?.properties).toMatchObject({
          private_channels: 1,
          private_channels_widened: 1,
          circles_widened: 1,
          private_threads: 1,
          private_threads_included: 1,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps Connect only for a shared channel alone in a new circle and moves to partners",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const seeded = yield* seedImport;
        const [eng = "", , , random = ""] = seeded.channelIds;
        const args = confirmArgs(seeded);

        yield* db.chatImportChannel.updateMany({
          where: { id: { in: [eng, random] } },
          data: { sharedWithTeamIds: ["TPARTNER"], reconnectAfterImport: true },
        });

        const result = yield* runMutator(chatImportServerMutators.confirmCircles, {
          args: {
            ...args,
            groups: [
              ...args.groups,
              {
                groupId: createId(),
                name: "Partner",
                emoji: "🤝",
                channelIds: Array.make(random),
                widenedChannelIds: [],
                target: {
                  _tag: "create" as const,
                  slug: "slack-partner",
                  visibility: "private" as const,
                },
              },
            ],
            skippedChannelIds: [],
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);

        const channels = yield* db.chatImportChannel.findMany({
          where: { importId: seeded.importId },
          orderBy: { name: "asc" },
          select: { name: true, reconnectAfterImport: true },
        });

        expect(channels).toStrictEqual([
          { name: "eng", reconnectAfterImport: false },
          { name: "eng-alerts", reconnectAfterImport: false },
          { name: "general", reconnectAfterImport: false },
          { name: "random", reconnectAfterImport: true },
        ]);
        expect(
          yield* db.chatImport.findUniqueOrThrow({ where: { id: seeded.importId } }),
        ).toMatchObject({ wizardStep: "partners", circlesStatus: "queued" });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects members who are not workspace admins without scheduling circle creation",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);

        const result = yield* runMutator(chatImportServerMutators.confirmCircles, {
          args,
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({ message: "Only Workspace admins can import from Slack." }),
            ),
          ),
        ).toBe(true);
        expect(yield* createCirclesJobs).toStrictEqual([]);
        expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects a new circle without exactly one emoji before recording anything",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const invalid = Exit.fail(
          new InvalidArgumentException({
            message: "Each new Circle needs one emoji.",
            argumentName: "groups",
          }),
        );

        const results = yield* Effect.forEach(
          ["rocket", ":rocket:", "🚀🚀", "🚀 launch"],
          (emoji) =>
            runMutator(chatImportServerMutators.confirmCircles, {
              args: {
                ...args,
                groups: args.groups.map((group) =>
                  group.target._tag === "create" ? { ...group, emoji } : group,
                ),
              },
              ctx: brunoContext,
            }).pipe(Effect.exit),
        );

        expect(results.every((result) => Equal.equals(result, invalid))).toBe(true);
        expect(
          yield* db.chatImport.findUniqueOrThrow({ where: { id: seeded.importId } }),
        ).toMatchObject({ circlesConfirmedAt: null, circlesStatus: "idle", wizardStep: "circles" });
        expect(yield* createCirclesJobs).toStrictEqual([]);
        expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "passes folds to the client effect and captures the fold count",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const seeded = yield* seedImport;
        const incident = yield* db.chatImportChannel.create({
          data: {
            importId: seeded.importId,
            sourceChannelId: "C_incident-7",
            name: "incident-7",
            isArchived: true,
          },
        });
        const args = confirmArgs(seeded);
        const [engineering] = args.groups;

        const result = yield* runMutator(chatImportServerMutators.confirmCircles, {
          args: {
            ...args,
            folds: [{ channelId: incident.id, groupId: engineering?.groupId ?? "" }],
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);
        expect(
          yield* db.chatImportChannel.findUniqueOrThrow({ where: { id: incident.id } }),
        ).toMatchObject({ groupId: engineering?.groupId, decision: "fold", skipReason: null });

        const captures = yield* posthog.getCapturedEvents;
        const confirmed = captures.filter(({ event }) => event === "import_circles_confirmed");

        expect(confirmed).toHaveLength(1);
        expect(confirmed[0]?.properties).toMatchObject({
          import_id: seeded.importId,
          kept: 1,
          merged: 2,
          skipped: 1,
          folded: 1,
          circles_to_create: 1,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "derives skip reasons from evidence and captures how the review changed the proposal",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const seeded = yield* seedReviewedProposal;
        const { channelIds: ids, groupIds } = seeded;
        const selectedGroupId = createId();

        const result = yield* runMutator(chatImportServerMutators.confirmCircles, {
          args: {
            importId: seeded.importId,
            createdAt: Date.now(),
            groups: [
              {
                groupId: groupIds.engineering,
                name: "Engineering",
                emoji: "🛠️",
                channelIds: Array.make(
                  ids.general,
                  ids.eng,
                  ids.engAlerts,
                  ids.designCrit,
                  ids.ops,
                ),
                widenedChannelIds: [],
                target: {
                  _tag: "create" as const,
                  slug: "slack-eng",
                  visibility: "public" as const,
                },
              },
              {
                groupId: groupIds.design,
                name: "Design",
                emoji: "🎨",
                channelIds: Array.make(ids.design),
                widenedChannelIds: [],
                target: {
                  _tag: "create" as const,
                  slug: "slack-design",
                  visibility: "public" as const,
                },
              },
              {
                groupId: selectedGroupId,
                name: "Feeds",
                emoji: "📡",
                channelIds: Array.make(ids.oldAlerts),
                widenedChannelIds: [],
                target: {
                  _tag: "create" as const,
                  slug: "slack-feeds",
                  visibility: "private" as const,
                },
              },
            ],
            folds: [],
            skippedChannelIds: [
              ids.misc,
              ids.fading,
              ids.deployFeed,
              ids.dormant,
              ids.botNoise,
              ids.busy,
            ],
          },
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);

        const skipped = yield* db.chatImportChannel.findMany({
          where: { importId: seeded.importId, decision: "skip" },
          select: { name: true, skipReason: true },
        });

        expect(
          Object.fromEntries(skipped.map(({ name, skipReason }) => [name, skipReason])),
        ).toStrictEqual({
          misc: "user",
          fading: "inactive",
          "deploy-feed": "botFeed",
          dormant: "inactive",
          "bot-noise": "botFeed",
          busy: "user",
        });

        const captures = yield* posthog.getCapturedEvents;
        const confirmed = captures.filter(({ event }) => event === "import_circles_confirmed");

        expect(confirmed).toHaveLength(1);
        expect(confirmed[0]?.properties).toMatchObject({
          import_id: seeded.importId,
          kept: 2,
          merged: 5,
          skipped: 6,
          folded: 0,
          circles_to_create: 3,
          skipped_inactive: 2,
          suggestions_accepted: 2,
          probed: 2,
          worth_a_look_shown: 3,
          worth_a_look_moved: 2,
          worth_a_look_kept: 1,
          merges: 1,
          circles_created_from_selection: 1,
          brought_back: 1,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "keeps the confirmation committed when the analytics capture fails",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const seeded = yield* seedImport;

        yield* posthog.failCaptures;

        const result = yield* runMutator(chatImportServerMutators.confirmCircles, {
          args: confirmArgs(seeded),
          ctx: brunoContext,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);
        expect(
          yield* db.chatImport.findUniqueOrThrow({ where: { id: seeded.importId } }),
        ).toMatchObject({ circlesStatus: "queued", wizardStep: "people" });
        expect(yield* createCirclesJobs).toHaveLength(1);
        expect(
          (yield* posthog.getCaptureAttempts).filter(
            ({ event }) => event === "import_circles_confirmed",
          ),
        ).toHaveLength(1);
        expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
