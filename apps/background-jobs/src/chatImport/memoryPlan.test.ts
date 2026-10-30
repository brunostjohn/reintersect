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

const HISTORY_DAYS = 90;
const LARGE_WORKSPACE_CHANNELS = 300;
const LARGE_WORKSPACE_UNITS = LARGE_WORKSPACE_CHANNELS * HISTORY_DAYS;
const OVERFLOW_CHANNELS =
  Math.ceil((CHAT_IMPORT_MEMORY_MAX_UNITS - LARGE_WORKSPACE_UNITS) / HISTORY_DAYS) + 1;

const BUSY_DAY_MESSAGES = 30;

const busyMessageAt = (n: number) => new Date(Date.UTC(2026, 2, 12, 9, n)).toISOString();

const busyBound = ({ at, id }: PlannedMessage) => ({
  at: Date.parse(at),
  id,
});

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

interface PlannedMessage {
  readonly at: string;
  readonly id: string;
}

interface WindowUnitOptions {
  readonly channel: string;
  readonly from: PlannedMessage;
  readonly through?: PlannedMessage;
}

const windowUnit = ({ channel, from, through = from }: WindowUnitOptions) => {
  const day = from.at.slice(0, 10);

  return {
    kind: "window",
    key: `${BRUNO_TEAM_ID}:${channel}:${day}`,
    at: Date.parse(through.at),
    window: {
      day,
      part: 0,
      from: { at: Date.parse(from.at), id: from.id },
      through: { at: Date.parse(through.at), id: through.id },
      privateSource: true,
      sourceChannelId: channel,
      teamId: BRUNO_TEAM_ID,
    },
  };
};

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
      message({
        authorId: BOT_ID,
        channel: "C_BOT",
        createdAt: "2026-03-02T09:00:00.000Z",
        ts: "1.0",
      }),
      message({
        channel: "C_OUTSIDE",
        createdAt: "2026-03-03T09:00:00.000Z",
        outsideWindow: true,
        ts: "1.0",
      }),
      message({
        channel: "C_EMPTY",
        createdAt: "2026-03-04T09:00:00.000Z",
        plainText: "",
        ts: "1.0",
      }),
      message({
        authorId: null,
        channel: "C_ORPHAN",
        createdAt: "2026-03-05T09:00:00.000Z",
        ts: "1.0",
      }),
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
      message({
        channel: "C_PROMOTED",
        createdAt: "2026-03-07T09:00:00.000Z",
        promotedAt: new Date("2026-03-07T09:00:00.000Z"),
        ts: "1.0",
      }),
      message({ channel: "C_TIE_B", createdAt: "2026-03-08T12:00:00.000Z", ts: "1.0" }),
      message({ channel: "C_TIE_A", createdAt: "2026-03-08T12:00:00.000Z", ts: "1.0" }),
      message({ channel: "C_SPLIT", createdAt: "2026-03-09T23:58:00.000Z", ts: "1.0" }),
      message({ channel: "C_SPLIT", createdAt: "2026-03-10T00:01:00.000Z", ts: "2.0" }),
    ],
  });
});

interface SeedChannelDaysOptions {
  readonly prefix: string;
  readonly channels: number;
}

const seedChannelDays = Effect.fn("test.seedChannelDays")(function* ({
  prefix,
  channels,
}: SeedChannelDaysOptions) {
  const db = yield* PrismaService;

  yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "ChatArchiveMessage" (
      "id", "organizationId", "importId", "provider", "teamId", "sourceChannelId",
      "sourceChannelName", "sourceMessageId", "kind", "authorId", "plainText", "createdAt"
    )
    SELECT ${prefix}::text || '_' || n, ${REINTERSECT_ORG_ID}, ${IMPORT_ID},
      'slack'::"ChatImportProvider", ${BRUNO_TEAM_ID},
      'C_' || ${prefix}::text || '_' || slot.channel, 'c_' || ${prefix}::text || '_' || slot.channel,
      n || '.000100', 'message'::"ChatArchiveMessageKind", ${HUMAN_ID}, 'Synthetic message ' || n,
      timestamp '2026-01-01' + slot.day * interval '1 day' + slot.channel * interval '10 seconds'
    FROM generate_series(0, ${channels * HISTORY_DAYS - 1}::int) AS n,
      LATERAL (
        SELECT n / ${HISTORY_DAYS}::int AS channel, n % ${HISTORY_DAYS}::int AS day
      ) AS slot
  `);
});

describe("planChatImportMemory", () => {
  it.effect("plans every human channel day, however quiet, and promoted posts newest first", () =>
    Effect.gen(function* () {
      yield* seedEdgeCases;

      const plan = yield* planChatImportMemory(IMPORT_ID);

      expect(plan).toEqual({
        capped: false,
        posts: 1,
        units: [
          windowUnit({
            channel: "C_SPLIT",
            from: { at: "2026-03-10T00:01:00.000Z", id: "C_SPLIT_2.0" },
          }),
          windowUnit({
            channel: "C_SPLIT",
            from: { at: "2026-03-09T23:58:00.000Z", id: "C_SPLIT_1.0" },
          }),
          windowUnit({
            channel: "C_TIE_A",
            from: { at: "2026-03-08T12:00:00.000Z", id: "C_TIE_A_1.0" },
          }),
          windowUnit({
            channel: "C_TIE_B",
            from: { at: "2026-03-08T12:00:00.000Z", id: "C_TIE_B_1.0" },
          }),
          { kind: "post", key: POST_ID, at: Date.parse(PARENT_AT), postId: POST_ID },
          windowUnit({
            channel: "C_KEEP",
            from: { at: "2026-03-01T08:00:00.000Z", id: "C_KEEP_1.0" },
            through: { at: "2026-03-01T15:00:00.000Z", id: "C_KEEP_3.0" },
          }),
        ],
        windows: 5,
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

  it.effect("splits a busy channel day into parts that each fit one extraction window", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createImport;
      yield* db.chatArchiveMessage.createMany({
        data: Array.makeBy(BUSY_DAY_MESSAGES, (n) =>
          message({
            channel: "C_BUSY",
            createdAt: busyMessageAt(n),
            plainText: `${n} ${"the rota stays the same this week ".repeat(160)}`,
            ts: `${n}.0`,
          }),
        ),
      });

      const plan = yield* planChatImportMemory(IMPORT_ID);
      const busyMessage = (n: number) => ({ at: busyMessageAt(n), id: `C_BUSY_${n}.0` });

      expect(plan).toMatchObject({ capped: false, posts: 0, windows: 3 });
      expect(Array.map(plan.units, ({ key }) => key)).toEqual([
        `${BRUNO_TEAM_ID}:C_BUSY:2026-03-12:2`,
        `${BRUNO_TEAM_ID}:C_BUSY:2026-03-12:1`,
        `${BRUNO_TEAM_ID}:C_BUSY:2026-03-12`,
      ]);
      expect(
        Array.map(plan.units, (unit) =>
          unit.kind === "post" ? null : [unit.window.part, unit.window.from, unit.window.through],
        ),
      ).toEqual([
        [2, busyBound(busyMessage(24)), busyBound(busyMessage(29))],
        [1, busyBound(busyMessage(12)), busyBound(busyMessage(23))],
        [0, busyBound(busyMessage(0)), busyBound(busyMessage(11))],
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "covers 90 days of a 300 channel workspace in one aggregated query, then caps past the bound",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* createImport;
        yield* seedChannelDays({ prefix: "large", channels: LARGE_WORKSPACE_CHANNELS });

        const findMany = vi.spyOn(db.chatArchiveMessage, "findMany");
        const queryRaw = vi.spyOn(db, "$queryRaw");
        const covered = yield* planChatImportMemory(IMPORT_ID);
        const coveredAts = Array.map(covered.units, ({ at }) => at);

        expect(findMany).not.toHaveBeenCalled();
        expect(queryRaw).toHaveBeenCalledOnce();
        expect(covered).toMatchObject({ capped: false, posts: 0, windows: LARGE_WORKSPACE_UNITS });
        expect(covered.units).toHaveLength(LARGE_WORKSPACE_UNITS);
        expect(covered.units[0]).toEqual(
          windowUnit({
            channel: "C_large_299",
            from: { at: "2026-03-31T00:49:50.000Z", id: "large_26999" },
          }),
        );
        expect(coveredAts).toEqual(Array.sort(coveredAts, Order.reverse(Order.number)));

        yield* seedChannelDays({ prefix: "overflow", channels: OVERFLOW_CHANNELS });

        const capped = yield* planChatImportMemory(IMPORT_ID);
        const cappedAts = Array.map(capped.units, ({ at }) => at);

        expect(LARGE_WORKSPACE_UNITS + OVERFLOW_CHANNELS * HISTORY_DAYS).toBeGreaterThan(
          CHAT_IMPORT_MEMORY_MAX_UNITS,
        );
        expect(capped).toMatchObject({
          capped: true,
          posts: 0,
          windows: CHAT_IMPORT_MEMORY_MAX_UNITS,
        });
        expect(capped.units).toHaveLength(CHAT_IMPORT_MEMORY_MAX_UNITS);
        expect(cappedAts).toEqual(Array.sort(cappedAts, Order.reverse(Order.number)));
        expect(capped.units[0]).toEqual(covered.units[0]);
      }).pipe(Effect.provide(testLayer)),
    120_000,
  );
});
