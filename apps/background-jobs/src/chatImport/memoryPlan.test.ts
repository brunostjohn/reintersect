import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  emptyContent,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { vi } from "vitest";
import { CHAT_IMPORT_MEMORY_MAX_UNITS } from "#chatImport/constants";
import { planChatImportMemory } from "#chatImport/memoryPlan";

const IMPORT_ID = "chat-import-memory-plan";
const POST_ID = "chat-import-memory-plan-post";
const HUMAN_ID = "plan-person-human";
const BOT_ID = "plan-person-bot";
const PARENT_AT = "2026-03-06T09:00:00.000Z";

const SCALE_CHANNELS = 50;
const SCALE_DAYS = 40;
const SCALE_MESSAGES_PER_DAY = 25;
const SCALE_MESSAGES = SCALE_CHANNELS * SCALE_DAYS * SCALE_MESSAGES_PER_DAY;

const testLayer = createAllDbsLayer({ seed: true });

const createImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
      messagesStatus: "completed",
      filesStatus: "completed",
      memoryStatus: "queued",
    },
  });
  yield* db.chatImportPerson.createMany({
    data: [
      { id: HUMAN_ID, importId: IMPORT_ID, sourceUserId: "U_HUMAN", displayName: "Human" },
      { id: BOT_ID, importId: IMPORT_ID, sourceUserId: "B_BOT", displayName: "bot", isBot: true },
    ],
  });
});

interface PlanMessageOptions {
  readonly authorId?: string | null;
  readonly channel: string;
  readonly createdAt: string;
  readonly kind?: "message" | "threadParent" | "threadReply";
  readonly outsideWindow?: boolean;
  readonly plainText?: string;
  readonly postId?: string;
  readonly promotedAt?: Date;
  readonly sourceThreadId?: string;
  readonly ts: string;
}

const message = (options: PlanMessageOptions) => ({
  id: `${options.channel}_${options.ts}`,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  sourceChannelId: options.channel,
  provider: "slack" as const,
  sourceChannelName: options.channel.toLowerCase(),
  sourceMessageId: options.ts,
  sourceThreadId: options.sourceThreadId ?? null,
  kind: options.kind ?? "message",
  authorId: options.authorId === undefined ? HUMAN_ID : options.authorId,
  plainText: options.plainText ?? `Message ${options.ts}`,
  outsideWindow: options.outsideWindow ?? false,
  postId: options.postId ?? null,
  promotedAt: options.promotedAt ?? null,
  createdAt: new Date(options.createdAt),
});

const humanPair = (channel: string, day: string) => [
  message({ channel, createdAt: `${day}T08:00:00.000Z`, ts: "1.0" }),
  message({ channel, createdAt: `${day}T08:30:00.000Z`, ts: "2.0" }),
];

const windowUnit = (channel: string, day: string, at: string) => ({
  kind: "window",
  key: `${BRUNO_TEAM_ID}:${channel}:${day}`,
  at: Date.parse(at),
  window: { day, privateSource: true, sourceChannelId: channel, teamId: BRUNO_TEAM_ID },
});

const seedEdgeCases = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* createImport;
  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      authorId: BRUNO_MEMBER_ID,
      content: emptyContent,
      teamId: BRUNO_TEAM_ID,
      title: emptyContent,
    },
  });
  yield* db.chatArchiveMessage.createMany({
    data: [
      message({
        channel: "C_KEEP",
        createdAt: "2026-03-01T08:00:00.000Z",
        kind: "threadParent",
        sourceThreadId: "1.0",
        ts: "1.0",
      }),
      message({ channel: "C_KEEP", createdAt: "2026-03-01T08:30:00.000Z", ts: "2.0" }),
      message({
        channel: "C_KEEP",
        createdAt: "2026-03-01T15:00:00.000Z",
        kind: "threadReply",
        sourceThreadId: "1.0",
        ts: "3.0",
      }),
      ...humanPair("C_BOT", "2026-03-02"),
      message({
        authorId: BOT_ID,
        channel: "C_BOT",
        createdAt: "2026-03-02T09:00:00.000Z",
        ts: "3.0",
      }),
      ...humanPair("C_OUTSIDE", "2026-03-03"),
      message({
        channel: "C_OUTSIDE",
        createdAt: "2026-03-03T09:00:00.000Z",
        outsideWindow: true,
        ts: "3.0",
      }),
      ...humanPair("C_EMPTY", "2026-03-04"),
      message({
        channel: "C_EMPTY",
        createdAt: "2026-03-04T09:00:00.000Z",
        plainText: "",
        ts: "3.0",
      }),
      ...humanPair("C_ORPHAN", "2026-03-05"),
      message({
        authorId: null,
        channel: "C_ORPHAN",
        createdAt: "2026-03-05T09:00:00.000Z",
        ts: "3.0",
      }),
      ...humanPair("C_THREAD", "2026-03-06"),
      message({
        channel: "C_THREAD",
        createdAt: PARENT_AT,
        kind: "threadParent",
        postId: POST_ID,
        promotedAt: new Date(PARENT_AT),
        sourceThreadId: "9.0",
        ts: "9.0",
      }),
      message({
        channel: "C_THREAD",
        createdAt: "2026-03-06T10:00:00.000Z",
        kind: "threadReply",
        sourceThreadId: "9.0",
        ts: "10.0",
      }),
      ...humanPair("C_PROMOTED", "2026-03-07"),
      message({
        channel: "C_PROMOTED",
        createdAt: "2026-03-07T09:00:00.000Z",
        promotedAt: new Date("2026-03-07T09:00:00.000Z"),
        ts: "3.0",
      }),
      ...humanPair("C_TIE_B", "2026-03-08"),
      message({ channel: "C_TIE_B", createdAt: "2026-03-08T12:00:00.000Z", ts: "3.0" }),
      ...humanPair("C_TIE_A", "2026-03-08"),
      message({ channel: "C_TIE_A", createdAt: "2026-03-08T12:00:00.000Z", ts: "3.0" }),
      message({ channel: "C_SPLIT", createdAt: "2026-03-09T23:58:00.000Z", ts: "1.0" }),
      message({ channel: "C_SPLIT", createdAt: "2026-03-09T23:59:00.000Z", ts: "2.0" }),
      message({ channel: "C_SPLIT", createdAt: "2026-03-10T00:01:00.000Z", ts: "3.0" }),
      message({ channel: "C_SPLIT", createdAt: "2026-03-10T00:02:00.000Z", ts: "4.0" }),
    ],
  });
});

const seedScaleArchive = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* createImport;
  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "ChatArchiveMessage" (
      "id", "organizationId", "importId", "provider", "teamId", "sourceChannelId",
      "sourceChannelName", "sourceMessageId", "kind", "authorId", "plainText", "createdAt"
    )
    SELECT 'scale_' || n, ${REINTERSECT_ORG_ID}, ${IMPORT_ID}, 'slack'::"ChatImportProvider",
      ${BRUNO_TEAM_ID},
      'C_' || slot.channel, 'c_' || slot.channel, n || '.000100',
      'message'::"ChatArchiveMessageKind", ${HUMAN_ID}, 'Synthetic message ' || n,
      timestamp '2026-01-01' + slot.day * interval '1 day' + slot.channel * interval '10 minutes'
        + n % ${SCALE_MESSAGES_PER_DAY}::int * interval '10 seconds'
    FROM generate_series(0, ${SCALE_MESSAGES - 1}::int) AS n,
      LATERAL (
        SELECT n / ${SCALE_MESSAGES_PER_DAY}::int % ${SCALE_CHANNELS}::int AS channel,
          n / ${SCALE_MESSAGES_PER_DAY}::int / ${SCALE_CHANNELS}::int AS day
      ) AS slot
  `);
});

describe("planChatImportMemory", () => {
  it.effect("plans busy human channel days and promoted posts newest first", () =>
    Effect.gen(function* () {
      yield* seedEdgeCases;

      const plan = yield* planChatImportMemory(IMPORT_ID);

      expect(plan).toEqual({
        capped: false,
        posts: 1,
        units: [
          windowUnit("C_TIE_A", "2026-03-08", "2026-03-08T12:00:00.000Z"),
          windowUnit("C_TIE_B", "2026-03-08", "2026-03-08T12:00:00.000Z"),
          { kind: "post", key: POST_ID, at: Date.parse(PARENT_AT), postId: POST_ID },
          windowUnit("C_KEEP", "2026-03-01", "2026-03-01T15:00:00.000Z"),
        ],
        windows: 3,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves replies of a promoted thread whose starter is not the thread id out", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createImport;
      yield* db.teamMessageBoardPost.create({
        data: {
          id: POST_ID,
          authorId: BRUNO_MEMBER_ID,
          content: emptyContent,
          teamId: BRUNO_TEAM_ID,
          title: emptyContent,
        },
      });
      yield* db.chatArchiveMessage.createMany({
        data: [
          ...humanPair("C_FORUM", "2026-03-11"),
          message({
            channel: "C_FORUM",
            createdAt: "2026-03-11T09:00:00.000Z",
            kind: "threadParent",
            postId: POST_ID,
            promotedAt: new Date("2026-03-11T09:00:00.000Z"),
            sourceThreadId: "T_FORUM",
            ts: "9.0",
          }),
          message({
            channel: "C_FORUM",
            createdAt: "2026-03-11T10:00:00.000Z",
            kind: "threadReply",
            sourceThreadId: "T_FORUM",
            ts: "10.0",
          }),
        ],
      });

      const plan = yield* planChatImportMemory(IMPORT_ID);

      expect(plan.units).toEqual([
        { kind: "post", key: POST_ID, at: Date.parse("2026-03-11T09:00:00.000Z"), postId: POST_ID },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "plans a 50,000 message archive with one aggregated query and no message rows",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedScaleArchive;

        const stored = yield* db.chatArchiveMessage.count({ where: { importId: IMPORT_ID } });
        const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");
        const queryRaw = vi.spyOn(db, "$queryRaw");
        const plan = yield* planChatImportMemory(IMPORT_ID);
        const ats = Array.map(plan.units, ({ at }) => at);

        expect(stored).toBe(SCALE_MESSAGES);
        expect(findMany).not.toHaveBeenCalled();
        expect(queryRaw).toHaveBeenCalledOnce();
        expect(plan).toMatchObject({
          capped: true,
          posts: 0,
          windows: CHAT_IMPORT_MEMORY_MAX_UNITS,
        });
        expect(plan.units).toHaveLength(CHAT_IMPORT_MEMORY_MAX_UNITS);
        expect(plan.units[0]).toEqual(windowUnit("C_49", "2026-02-09", "2026-02-09T08:14:00.000Z"));
        expect(plan.units.at(-1)).toEqual(
          windowUnit("C_0", "2026-01-11", "2026-01-11T00:04:00.000Z"),
        );
        expect(ats).toEqual(Array.sort(ats, Order.reverse(Order.number)));
      }).pipe(Effect.provide(testLayer)),
    60_000,
  );
});
