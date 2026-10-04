import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  emptyContent,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { planChatImportMemory } from "#chatImport/memoryPlan";
import {
  buildChatArchiveMemorySource,
  SlackMemoryCircleRemovedError,
} from "#memory/chatArchiveSource";
import { MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import {
  SLACK_MEMORY_IMPORT_ID,
  SLACK_MEMORY_POST_ID,
  seedSlackMemoryArchive,
} from "#testFixtures/chatArchiveMemory";

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.mergeAll(createAllDbsLayer({ seed: true }), MeilisearchTestLayer)),
);

const PROMOTED_PARENT_TS = `${new Date("2026-09-10T10:00:00.000Z").getTime() / 1000}.000100`;

interface SeedChannelDayOptions {
  readonly channel: string;
  readonly day: string;
  readonly texts: ReadonlyArray<string>;
}

const seedChannelDay = ({ channel, day, texts }: SeedChannelDayOptions) =>
  Effect.flatMap(PrismaService, (db) => {
    const dayStart = new Date(`${day}T00:00:00.000Z`).getTime();

    return db.chatArchiveMessage.createMany({
      data: texts.map((plainText, n) => ({
        id: `${channel}_${n}`,
        organizationId: REINTERSECT_ORG_ID,
        importId: SLACK_MEMORY_IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        sourceChannelId: channel,
        provider: "slack" as const,
        sourceChannelName: channel.toLowerCase(),
        sourceMessageId: `${dayStart / 1000 + n}.000100`,
        kind: "message" as const,
        authorId: "memory-person-bruno",
        plainText,
        createdAt: new Date(dayStart + n * 1000),
      })),
    });
  });

const buildWindow = (window: { readonly day: string; readonly sourceChannelId: string }) =>
  buildChatArchiveMemorySource({
    currentDate: "2026-09-27",
    importId: SLACK_MEMORY_IMPORT_ID,
    organizationId: REINTERSECT_ORG_ID,
    provider: "slack",
    window: { ...window, teamId: BRUNO_TEAM_ID },
  });

const longNote = (n: number) =>
  `Note ${String(n).padStart(4, "0")} ${"the rota stays the same this week ".repeat(20)}`.slice(
    0,
    600,
  );

describe("planChatImportMemory", () => {
  it.effect("plans promoted posts and busy channel days newest first", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const plan = yield* planChatImportMemory(SLACK_MEMORY_IMPORT_ID);

      expect(Array.map(plan.units, ({ key }) => key)).toEqual([
        `${BRUNO_TEAM_ID}:C_RANDOM:2026-09-12`,
        SLACK_MEMORY_POST_ID,
        `${BRUNO_TEAM_ID}:C_OPS:2026-09-10`,
      ]);
      expect(plan).toMatchObject({ capped: false, posts: 1, windows: 2 });
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("buildChatArchiveMemorySource", () => {
  it.effect("renders one channel day without bots, promoted threads or older context", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const built = yield* buildChatArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        window: { day: "2026-09-10", sourceChannelId: "C_OPS", teamId: BRUNO_TEAM_ID },
      });
      const { source } = built;

      expect(source.mode).toStrictEqual({
        personalExtraction: false,
        sourceKind: "circle_conversation",
      });
      expect(Array.map(source.newMessages, ({ from, text }) => ({ from, text }))).toEqual([
        {
          from: null,
          text: "Author: Kai\n\nThe staging database moves to the new cluster on Friday.",
        },
        { from: "m1", text: "Then I will freeze migrations from Thursday night." },
        { from: null, text: "Author: Kai\n\nWorks for me." },
      ]);
      expect(source.newMessages[0]?.observedOn).toBe("2026-09-10T10:00:00+01:00");
      expect(source.circles).toMatchObject([{ handle: "c1", isPrimary: true }]);
      expect(source.identities.circleIds).toEqual([{ handle: "c1", teamId: BRUNO_TEAM_ID }]);
      expect(source.identities.messageIds[0]).toMatchObject({
        kind: "connector",
        externalRef: "slack:C_OPS:2026-09-10",
        eventId: "sam_ops_1",
        authorMemberId: null,
        externalUrl: expect.stringMatching(/\/circles\/[^/]+\/slack$/),
      });
      expect(built.truncated).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("points a Discord window at the Discord archive", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const { source } = yield* buildChatArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "discord",
        window: { day: "2026-09-10", sourceChannelId: "C_OPS", teamId: BRUNO_TEAM_ID },
      });

      expect(source.identities.messageIds[0]).toMatchObject({
        externalRef: "discord:C_OPS:2026-09-10",
        externalUrl: expect.stringMatching(/\/circles\/[^/]+\/discord$/),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("looks up promoted thread parents only for the window's channel and threads", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;

      const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");

      yield* buildWindow({ day: "2026-09-10", sourceChannelId: "C_OPS" });

      expect(
        findMany.mock.calls.filter(([args]) => args.where?.createdAt === undefined),
      ).toStrictEqual([
        [
          {
            where: {
              importId: SLACK_MEMORY_IMPORT_ID,
              sourceChannelId: "C_OPS",
              kind: "threadParent",
              postId: { not: null },
              OR: [
                { sourceThreadId: { in: [PROMOTED_PARENT_TS] } },
                { sourceThreadId: null, sourceMessageId: { in: [PROMOTED_PARENT_TS] } },
              ],
            },
            select: { sourceMessageId: true, sourceThreadId: true },
          },
        ],
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("drops replies of a promoted thread whose starter is not the thread id", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;
      yield* db.teamMessageBoardPost.create({
        data: {
          id: "memory-forum-post",
          authorId: BRUNO_MEMBER_ID,
          content: emptyContent,
          teamId: BRUNO_TEAM_ID,
          title: emptyContent,
        },
      });
      yield* db.chatArchiveMessage.createMany({
        data: Array.map(
          [
            {
              id: "forum_parent",
              sourceMessageId: "S_STARTER",
              kind: "threadParent" as const,
              plainText: "Which region should the new cluster run in?",
              postId: "memory-forum-post",
              promotedAt: new Date("2026-09-14T09:00:00.000Z"),
              createdAt: new Date("2026-09-14T09:00:00.000Z"),
            },
            {
              id: "forum_reply",
              sourceMessageId: "S_REPLY",
              kind: "threadReply" as const,
              plainText: "Frankfurt, it is closest to the customers.",
              createdAt: new Date("2026-09-14T09:05:00.000Z"),
            },
            {
              id: "forum_message",
              sourceMessageId: "S_MESSAGE",
              kind: "message" as const,
              plainText: "Standup moves to ten tomorrow.",
              createdAt: new Date("2026-09-14T09:10:00.000Z"),
            },
          ],
          (row) => ({
            ...row,
            organizationId: REINTERSECT_ORG_ID,
            importId: SLACK_MEMORY_IMPORT_ID,
            teamId: BRUNO_TEAM_ID,
            sourceChannelId: "C_FORUM",
            provider: "slack" as const,
            sourceChannelName: "forum",
            sourceThreadId: row.kind === "message" ? null : "T_FORUM",
            authorId: "memory-person-bruno",
          }),
        ),
      });

      const { source } = yield* buildWindow({ day: "2026-09-14", sourceChannelId: "C_FORUM" });

      expect(Array.map(source.newMessages, ({ text }) => text)).toEqual([
        "Standup moves to ten tomorrow.",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("pages through a busy channel day and keeps every message in order", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;
      yield* seedChannelDay({
        channel: "C_BUSY",
        day: "2026-09-14",
        texts: Array.makeBy(600, (n) => `Rota check ${n}.`),
      });

      const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");
      const built = yield* buildWindow({ day: "2026-09-14", sourceChannelId: "C_BUSY" });
      const windowLoads = findMany.mock.calls.filter(
        ([args]) => args.where?.createdAt !== undefined,
      );

      expect(windowLoads.length).toBeGreaterThan(1);
      expect(Array.map(built.source.newMessages, ({ text }) => text)).toStrictEqual(
        Array.makeBy(600, (n) => `Rota check ${n}.`),
      );
      expect(built.truncated).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("stops loading a channel day once the window budget is spent", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;
      yield* seedChannelDay({
        channel: "C_LOUD",
        day: "2026-09-15",
        texts: Array.makeBy(1000, longNote),
      });

      const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");
      const built = yield* buildWindow({ day: "2026-09-15", sourceChannelId: "C_LOUD" });
      const requestedRows = Array.reduce(
        findMany.mock.calls.filter(([args]) => args.where?.createdAt !== undefined),
        0,
        (total, [args]) => total + (args.take ?? Number.POSITIVE_INFINITY),
      );

      expect(requestedRows).toBeLessThan(1000);
      expect(built.truncated).toBe(true);
      expect(built.windowChars).toBe(MEMORY_WINDOW_MAX_CHARS);
      expect(Array.map(built.source.newMessages, ({ text }) => text)).toStrictEqual(
        Array.makeBy(MEMORY_WINDOW_MAX_CHARS / 600, longNote),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails with a typed error when the window's circle no longer exists", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const exit = yield* buildChatArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        provider: "slack",
        window: { day: "2026-09-10", sourceChannelId: "C_OPS", teamId: "team-removed" },
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackMemoryCircleRemovedError({
            message: "The circle this chat window was imported into no longer exists.",
            teamId: "team-removed",
          }),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );
});
