import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test";
import { BRUNO_TEAM_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import {
  buildSlackArchiveMemorySource,
  SlackMemoryCircleRemovedError,
} from "#memory/slackArchiveSource";
import { MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { planSlackImportMemory } from "#slackImport/memoryPlan";
import {
  SLACK_MEMORY_IMPORT_ID,
  SLACK_MEMORY_POST_ID,
  seedSlackMemoryArchive,
} from "#testFixtures/slackArchiveMemory";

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

    return db.slackArchiveMessage.createMany({
      data: texts.map((plainText, n) => ({
        id: `${channel}_${n}`,
        organizationId: REINTERSECT_ORG_ID,
        importId: SLACK_MEMORY_IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        slackChannelId: channel,
        slackChannelName: channel.toLowerCase(),
        ts: `${dayStart / 1000 + n}.000100`,
        kind: "message" as const,
        authorId: "memory-person-bruno",
        plainText,
        createdAt: new Date(dayStart + n * 1000),
      })),
    });
  });

const buildWindow = (window: { readonly day: string; readonly slackChannelId: string }) =>
  buildSlackArchiveMemorySource({
    currentDate: "2026-09-27",
    importId: SLACK_MEMORY_IMPORT_ID,
    organizationId: REINTERSECT_ORG_ID,
    window: { ...window, teamId: BRUNO_TEAM_ID },
  });

const longNote = (n: number) =>
  `Note ${String(n).padStart(4, "0")} ${"the rota stays the same this week ".repeat(20)}`.slice(
    0,
    600,
  );

describe("planSlackImportMemory", () => {
  it.effect("plans promoted posts and busy channel days newest first", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const plan = yield* planSlackImportMemory(SLACK_MEMORY_IMPORT_ID);

      expect(Array.map(plan.units, ({ key }) => key)).toEqual([
        `${BRUNO_TEAM_ID}:C_RANDOM:2026-09-12`,
        SLACK_MEMORY_POST_ID,
        `${BRUNO_TEAM_ID}:C_OPS:2026-09-10`,
      ]);
      expect(plan).toMatchObject({ capped: false, posts: 1, windows: 2 });
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("buildSlackArchiveMemorySource", () => {
  it.effect("renders one channel day without bots, promoted threads or older context", () =>
    Effect.gen(function* () {
      yield* seedSlackMemoryArchive;

      const built = yield* buildSlackArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        window: { day: "2026-09-10", slackChannelId: "C_OPS", teamId: BRUNO_TEAM_ID },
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
      });
      expect(built.truncated).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("looks up promoted thread parents only for the window's channel and threads", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedSlackMemoryArchive;

      const findMany = vi.spyOn(db.slackArchiveMessage, "findMany");

      yield* buildWindow({ day: "2026-09-10", slackChannelId: "C_OPS" });

      expect(
        findMany.mock.calls.filter(([args]) => args.where?.createdAt === undefined),
      ).toStrictEqual([
        [
          {
            where: {
              importId: SLACK_MEMORY_IMPORT_ID,
              slackChannelId: "C_OPS",
              kind: "threadParent",
              postId: { not: null },
              ts: { in: [PROMOTED_PARENT_TS] },
            },
            select: { ts: true },
          },
        ],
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

      const findMany = vi.spyOn(db.slackArchiveMessage, "findMany");
      const built = yield* buildWindow({ day: "2026-09-14", slackChannelId: "C_BUSY" });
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

      const findMany = vi.spyOn(db.slackArchiveMessage, "findMany");
      const built = yield* buildWindow({ day: "2026-09-15", slackChannelId: "C_LOUD" });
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

      const exit = yield* buildSlackArchiveMemorySource({
        currentDate: "2026-09-27",
        importId: SLACK_MEMORY_IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        window: { day: "2026-09-10", slackChannelId: "C_OPS", teamId: "team-removed" },
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(
          new SlackMemoryCircleRemovedError({
            message: "The circle this Slack window was imported into no longer exists.",
            teamId: "team-removed",
          }),
        ),
      );
    }).pipe(Effect.provide(testLayer)),
  );
});
