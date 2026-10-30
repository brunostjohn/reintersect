import { describe, expect, it } from "@effect/vitest";
import { StoryScheduling } from "@reintersect/background-jobs/services/storyScheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { type PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { observeRedisPublications, RedisTestLayer } from "@reintersect/effect/test/redis";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Layer } from "effect";
import { recordClaimedParticipants } from "#chatImport/claimParticipants";
import { STORY_ACCESS_CHANNEL } from "#collab/auth/publish";
import { StorySchedulerLive } from "#mutations/server/stories/scheduler";
import { CHAT_IMPORT_CLAIM_INDEX_CHUNK_SIZE, claimChatImportPerson } from "./claim";

const SCALE_POSTS = 10_000;

const SCALE_SEED_CHUNK_SIZE = 1000;

const prismaOperations: string[] = [];

const failingOperations: string[] = [];

const countedPrismaClientLayer = Layer.effect(
  PrismaClientService,
  Effect.map(
    PrismaClientService,
    (client) =>
      client.$extends({
        query: {
          $allOperations: ({ model, operation, args, query }) => {
            const name = `${model ?? "$raw"}.${operation}`;

            prismaOperations.push(name);

            return failingOperations.includes(name)
              ? Promise.reject(
                  new Prisma.PrismaClientKnownRequestError("deadlock detected", {
                    code: "P2034",
                    clientVersion: "test",
                  }),
                )
              : query(args);
          },
        },
      }) as unknown as PrismaClient,
  ),
).pipe(
  Layer.provide(
    createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
  ),
);

const testLayer = Layer.mergeAll(
  PrismaService.Default.pipe(Layer.provide(countedPrismaClientLayer)),
  BackgroundJobsTestLayer,
  RedisTestLayer,
  StorySchedulerLive.pipe(
    Layer.provide(StoryScheduling.DefaultWithoutDependencies),
    Layer.provide(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
  ),
);

const regatePayloads = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.map(
      Array.filter(jobs, ({ jobId }) => jobId === "regate-story-sources"),
      ({ payload }) => payload,
    ),
  ),
);

const regateOf = (teamId: string) =>
  expect.objectContaining({
    organizationId: REINTERSECT_ORG_ID,
    scope: { _tag: "circle", teamId },
  });

const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedImportedPersonOptions {
  readonly organizationId: string;
  readonly email: string;
}

const seedImportedPerson = Effect.fn("test.seedImportedPerson")(function* ({
  organizationId,
  email,
}: SeedImportedPersonOptions) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.create({
    data: { organizationId, provider: "slack", source: "export", status: "completed" },
  });
  const actor = yield* db.actor.create({
    data: { kind: "imported", displayName: "Fabia (Slack)" },
  });

  return yield* db.chatImportPerson.create({
    data: {
      importId: chatImport.id,
      sourceUserId: "U_FABIA",
      displayName: "Fabia",
      actorId: actor.id,
      contact: { create: { email } },
    },
  });
});

describe("claimChatImportPerson", () => {
  it.effect("hands imported conversations and replies to the joining member", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const person = yield* seedImportedPerson({
        organizationId: REINTERSECT_ORG_ID,
        email: "fabia@acme.test",
      });
      const elsewhere = yield* seedImportedPerson({
        organizationId: SANDBOX_ORG_ID,
        email: "fabia@acme.test",
      });
      const actorId = person.actorId ?? "";
      const post = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Launch plan"),
          content: textDocument("Kickoff"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: actorId,
        },
      });
      const otherPost = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Retro"),
          content: textDocument("Notes"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: FABIA_MEMBER_ID,
        },
      });
      const reply = yield* db.teamMessageBoardPostComment.create({
        data: { content: textDocument("Agreed"), postId: otherPost.id, authorId: actorId },
      });

      yield* claimChatImportPerson({
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        email: " Fabia@Acme.test",
      });

      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: person.id } }),
      ).toMatchObject({
        matchedMemberId: FABIA_MEMBER_ID,
        matchedUserId: FABIA_USER_ID,
        inviteStatus: "alreadyMember",
      });
      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: elsewhere.id } }),
      ).toMatchObject({ matchedMemberId: null });
      expect(
        (yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: post.id } })).authorId,
      ).toBe(FABIA_MEMBER_ID);
      expect(
        (yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id: reply.id } }))
          .authorId,
      ).toBe(FABIA_MEMBER_ID);

      const scheduled = yield* jobs.getScheduledJobs;

      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]).toMatchObject({
        jobId: "index-chat-import-conversations",
        payload: { postIds: expect.toSatisfy((ids: string[]) => ids.length === 2) },
      });
      expect(scheduled[0]?.payload).toMatchObject({
        postIds: expect.arrayContaining([post.id, otherPost.id]),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("adds the joining member to the import's circles their channels entitle them to", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const person = yield* seedImportedPerson({
        organizationId: REINTERSECT_ORG_ID,
        email: "fabia@acme.test",
      });
      const circle = (name: string, visibility: "public" | "private", createSlug: string | null) =>
        db.team
          .create({
            data: {
              name,
              emoji: "🔒",
              slug: `claim-${name}`,
              orgId: REINTERSECT_ORG_ID,
              visibility,
            },
          })
          .pipe(
            Effect.tap((team) =>
              db.chatImportGroup.create({
                data: {
                  importId: person.importId,
                  name,
                  emoji: "🔒",
                  position: 0,
                  confirmed: true,
                  teamId: team.id,
                  createSlug,
                  channels: {
                    create: {
                      importId: person.importId,
                      sourceChannelId: `C_${name}`,
                      name,
                      isPrivate: name !== "open",
                      memberSourceIds: name === "elsewhere" ? ["U_OTHER"] : ["U_FABIA"],
                    },
                  },
                },
              }),
            ),
          );
      const leads = yield* circle("leads", "private", "leads");
      const open = yield* circle("open", "public", "open");
      const elsewhere = yield* circle("elsewhere", "private", "elsewhere");
      const existing = yield* circle("existing", "private", null);
      const claim = claimChatImportPerson({
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        email: "fabia@acme.test",
      });

      const { publications } = yield* observeRedisPublications({ operation: claim });

      const joined = yield* db.teamMember.findMany({
        where: {
          memberId: FABIA_MEMBER_ID,
          teamId: { in: [leads.id, open.id, elsewhere.id, existing.id] },
        },
        select: { teamId: true },
      });

      expect(new Set(Array.map(joined, ({ teamId }) => teamId))).toStrictEqual(
        new Set([leads.id, open.id]),
      );
      expect(yield* regatePayloads).toHaveLength(2);
      expect(yield* regatePayloads).toEqual(
        expect.arrayContaining([regateOf(leads.id), regateOf(open.id)]),
      );
      expect(
        publications
          .filter(({ channel }) => channel === STORY_ACCESS_CHANNEL)
          .map(({ message }) => JSON.parse(message)),
      ).toStrictEqual([{ _tag: "member", memberId: FABIA_MEMBER_ID }]);

      const repeated = yield* observeRedisPublications({ operation: claim });

      expect(yield* regatePayloads).toHaveLength(2);
      expect(
        repeated.publications.filter(({ channel }) => channel === STORY_ACCESS_CHANNEL),
      ).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("counts the joining member into the conversations they're handed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const person = yield* seedImportedPerson({
        organizationId: REINTERSECT_ORG_ID,
        email: "fabia@acme.test",
      });
      const actorId = person.actorId ?? "";
      const sweptAt = new Date("2026-01-01T00:00:00.000Z");
      const opened = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Launch plan"),
          content: textDocument("Kickoff"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: actorId,
          createdAt: new Date("2026-09-01T00:00:00.000Z"),
        },
      });
      const repliedTo = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Retro"),
          content: textDocument("Notes"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          createdAt: new Date("2026-09-01T00:00:00.000Z"),
        },
      });
      const uncarded = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Draft"),
          content: textDocument("Not surfaced yet"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: actorId,
        },
      });

      yield* db.conversationCard.createMany({
        data: Array.map([opened, repliedTo], ({ id }) => ({
          id,
          teamId: ALL_HANDS_TEAM_ID,
          titleText: "Imported",
          updatedAt: sweptAt,
        })),
      });
      yield* db.teamMessageBoardPostComment.createMany({
        data: [
          {
            content: textDocument("First"),
            postId: repliedTo.id,
            authorId: actorId,
            createdAt: new Date("2026-09-02T00:00:00.000Z"),
          },
          {
            content: textDocument("Second"),
            postId: repliedTo.id,
            authorId: actorId,
            createdAt: new Date("2026-09-03T00:00:00.000Z"),
          },
          {
            content: textDocument("Note to self"),
            postId: repliedTo.id,
            authorId: actorId,
            internal: true,
            createdAt: new Date("2026-09-04T00:00:00.000Z"),
          },
          {
            content: textDocument("Following up"),
            postId: opened.id,
            authorId: FABIA_MEMBER_ID,
            createdAt: new Date("2026-09-05T00:00:00.000Z"),
          },
        ],
      });
      yield* db.conversationMember.createMany({
        data: [
          {
            teamId: ALL_HANDS_TEAM_ID,
            postId: opened.id,
            memberId: FABIA_MEMBER_ID,
            participant: true,
            messageCount: 1,
            lastMessageAt: new Date("2026-09-05T00:00:00.000Z"),
          },
          {
            teamId: ALL_HANDS_TEAM_ID,
            postId: repliedTo.id,
            memberId: FABIA_MEMBER_ID,
            waitingOn: true,
            waitingSince: new Date("2026-09-02T00:00:00.000Z"),
          },
        ],
      });

      const participantIn = (postId: string) =>
        db.conversationMember.findUnique({
          where: { postId_memberId: { postId, memberId: FABIA_MEMBER_ID } },
          select: { participant: true, waitingOn: true, messageCount: true, lastMessageAt: true },
        });
      const participants = Effect.all([
        participantIn(opened.id),
        participantIn(repliedTo.id),
        participantIn(uncarded.id),
      ]);
      const counted = [
        {
          participant: true,
          waitingOn: false,
          messageCount: 2,
          lastMessageAt: new Date("2026-09-05T00:00:00.000Z"),
        },
        {
          participant: true,
          waitingOn: true,
          messageCount: 2,
          lastMessageAt: new Date("2026-09-03T00:00:00.000Z"),
        },
        null,
      ];

      const claim = claimChatImportPerson({
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        email: "fabia@acme.test",
      });

      yield* claim;

      expect(yield* participants).toStrictEqual(counted);

      const cards = yield* db.conversationCard.findMany({
        where: { id: { in: [opened.id, repliedTo.id] } },
        select: { updatedAt: true },
      });

      expect(cards).toHaveLength(2);
      expect(Array.every(cards, ({ updatedAt }) => updatedAt > sweptAt)).toBe(true);

      yield* claim;

      expect(yield* participants).toStrictEqual(counted);

      yield* recordClaimedParticipants({
        memberId: FABIA_MEMBER_ID,
        postIds: [opened.id, repliedTo.id, uncarded.id, opened.id],
      });

      expect(yield* participants).toStrictEqual(counted);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("materialises the joining member's staged Slack direct messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const person = yield* seedImportedPerson({
        organizationId: REINTERSECT_ORG_ID,
        email: "fabia@acme.test",
      });

      yield* db.chatImportDirectMessage.create({
        data: {
          id: "sdm_claim",
          importId: person.importId,
          sourceDmId: "D0123456789",
          fromSourceUserId: "U_OTHER",
          toSourceUserId: "U_FABIA",
          sourceMessageId: "1757462400.000100",
          plainText: "Hello",
          reactions: [],
          createdAt: new Date("2026-09-10T00:00:00.000Z"),
        },
      });
      yield* claimChatImportPerson({
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        email: "fabia@acme.test",
      });

      const scheduled = yield* jobs.getScheduledJobs;

      expect(scheduled).toEqual([
        expect.objectContaining({
          jobId: "chat-import-materialize-dms",
          payload: { importId: person.importId, sourceUserId: "U_FABIA" },
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing when no imported person has the email", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      yield* claimChatImportPerson({
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        email: "nobody@acme.test",
      });

      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("finishes an interrupted claim and ignores a repeated one", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const person = yield* seedImportedPerson({
        organizationId: REINTERSECT_ORG_ID,
        email: "fabia@acme.test",
      });
      const handedOver = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Handed over"),
          content: textDocument("Already claimed"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: FABIA_MEMBER_ID,
        },
      });
      const pending = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Pending"),
          content: textDocument("Not yet claimed"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: person.actorId ?? "",
        },
      });
      const claim = claimChatImportPerson({
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        email: "fabia@acme.test",
      });

      yield* claim;

      expect(
        yield* db.teamMessageBoardPost.findMany({
          where: { id: { in: [handedOver.id, pending.id] } },
          select: { authorId: true },
        }),
      ).toStrictEqual([{ authorId: FABIA_MEMBER_ID }, { authorId: FABIA_MEMBER_ID }]);
      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: person.id } }),
      ).toMatchObject({ matchedMemberId: FABIA_MEMBER_ID, inviteStatus: "alreadyMember" });

      const scheduled = yield* jobs.getScheduledJobs;
      const scheduledBefore = scheduled.length;

      prismaOperations.length = 0;

      yield* claim;

      expect(scheduled).toHaveLength(scheduledBefore);
      expect(prismaOperations).toStrictEqual(["Member.findUnique", "ChatImportPerson.findMany"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("rolls the hand-over back when claiming the person fails, then claims on retry", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const person = yield* seedImportedPerson({
        organizationId: REINTERSECT_ORG_ID,
        email: "fabia@acme.test",
      });
      const actorId = person.actorId ?? "";
      const post = yield* db.teamMessageBoardPost.create({
        data: {
          title: textDocument("Launch plan"),
          content: textDocument("Kickoff"),
          teamId: ALL_HANDS_TEAM_ID,
          authorId: actorId,
        },
      });
      const reply = yield* db.teamMessageBoardPostComment.create({
        data: { content: textDocument("Agreed"), postId: post.id, authorId: actorId },
      });
      const claim = claimChatImportPerson({
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        email: "fabia@acme.test",
      });
      const authors = Effect.all({
        post: db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: post.id },
          select: { authorId: true },
        }),
        reply: db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: reply.id },
          select: { authorId: true },
        }),
        person: db.chatImportPerson.findUniqueOrThrow({
          where: { id: person.id },
          select: { matchedMemberId: true },
        }),
      });

      failingOperations.push("ChatImportPerson.updateMany");
      const failed = yield* Effect.exit(claim);
      failingOperations.length = 0;

      expect(Exit.isFailure(failed) && Cause.squash(failed.cause)).toMatchObject({
        _tag: "DbError",
      });
      expect(yield* authors).toStrictEqual({
        post: { authorId: actorId },
        reply: { authorId: actorId },
        person: { matchedMemberId: null },
      });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);

      yield* claim;

      expect(yield* authors).toStrictEqual({
        post: { authorId: FABIA_MEMBER_ID },
        reply: { authorId: FABIA_MEMBER_ID },
        person: { matchedMemberId: FABIA_MEMBER_ID },
      });
      expect(yield* jobs.getScheduledJobs).toEqual([
        expect.objectContaining({
          jobId: "index-chat-import-conversations",
          payload: { postIds: [post.id] },
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("hands a prolific author's posts over in a constant number of statements", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const person = yield* seedImportedPerson({
        organizationId: REINTERSECT_ORG_ID,
        email: "fabia@acme.test",
      });
      const actorId = person.actorId ?? "";
      const postIds = Array.makeBy(SCALE_POSTS, (index) => `post_scale_${index}`);

      yield* Effect.forEach(
        Array.chunksOf(postIds, SCALE_SEED_CHUNK_SIZE),
        (chunk) =>
          db.teamMessageBoardPost.createMany({
            data: Array.map(chunk, (id) => ({
              id,
              title: textDocument("Imported"),
              content: textDocument("Imported"),
              teamId: ALL_HANDS_TEAM_ID,
              authorId: actorId,
            })),
          }),
        { discard: true },
      );
      yield* db.teamMessageBoardPostComment.createMany({
        data: Array.flatMap(Array.take(postIds, 20), (postId) =>
          Array.makeBy(100, () => ({ content: textDocument("Reply"), postId, authorId: actorId })),
        ),
      });

      prismaOperations.length = 0;

      yield* claimChatImportPerson({
        memberId: FABIA_MEMBER_ID,
        userId: FABIA_USER_ID,
        email: "fabia@acme.test",
      });

      expect(prismaOperations).toStrictEqual([
        "Member.findUnique",
        "ChatImportPerson.findMany",
        "Actor.upsert",
        "TeamMessageBoardPost.updateManyAndReturn",
        "TeamMessageBoardPostComment.updateManyAndReturn",
        "$raw.$executeRaw",
        "$raw.$executeRaw",
        "ChatImportPerson.updateMany",
        "ChatImportGroup.findMany",
        "ChatImportDirectMessage.count",
      ]);
      expect(
        yield* db.teamMessageBoardPost.count({
          where: { id: { startsWith: "post_scale_" }, authorId: FABIA_MEMBER_ID },
        }),
      ).toBe(SCALE_POSTS);
      expect(yield* db.teamMessageBoardPostComment.count({ where: { authorId: actorId } })).toBe(0);

      const indexed = Array.flatMap(yield* jobs.getScheduledJobs, (job) =>
        job.jobId === "index-chat-import-conversations" ? job.payload.postIds : [],
      );

      expect(indexed).toHaveLength(SCALE_POSTS);
      expect(new Set(indexed)).toStrictEqual(new Set(postIds));
      expect(
        Array.filter(
          yield* jobs.getScheduledJobs,
          ({ jobId }) => jobId === "index-chat-import-conversations",
        ),
      ).toHaveLength(SCALE_POSTS / CHAT_IMPORT_CLAIM_INDEX_CHUNK_SIZE);
    }).pipe(Effect.provide(testLayer)),
  );
});
