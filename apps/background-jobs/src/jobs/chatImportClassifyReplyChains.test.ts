import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { TypeSafeUnavailableError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Cause, Effect, Layer, Option, Ref } from "effect";
import { scheduleMessagesFollowUps } from "#chatImport/messageFollowUps";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportClassifyReplyChains } from "#jobs/chatImportClassifyReplyChains";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "chat-import-reply-chains";
const HELP = "C_HELP";
const FOLD = "C_FOLD";
const THREAD = "T_RELEASE";

const jevCalls: string[] = [];

const answers = (smallTalk: boolean) => ({
  model: "jev-test",
  answers: {
    conversation: { type: "noul", noul: smallTalk ? 0.1 : 0.92 },
    smallTalk: { type: "noul", noul: smallTalk ? 0.95 : 0.04 },
    substance: {
      type: "score",
      score: smallTalk ? 0 : 3,
      confidence: 0.9,
      legend: {},
      probabilities: {},
    },
  },
  usage: { input_tokens: 120, output_tokens: 6 },
});

const StubJev = Layer.succeed(
  TypeSafe,
  TypeSafe.make({
    isConfigured: true,
    systemOne: (request) =>
      Effect.sync(() => {
        const state = JSON.stringify(request.state);

        jevCalls.push(state);

        return answers(state.includes('"lol"')) as never;
      }),
  }),
);

const UnconfiguredJev = Layer.succeed(
  TypeSafe,
  TypeSafe.make({
    isConfigured: false,
    systemOne: () => Effect.fail(new TypeSafeUnavailableError({ message: "not configured" })),
  }),
);

const dbsLayer = createAllDbsLayer({ seed: true });

const testLayer = Layer.mergeAll(MemorySchedulingNoop, dbsLayer, ChatImportSchedulingTest, StubJev);

const unconfiguredLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  dbsLayer,
  ChatImportSchedulingTest,
  UnconfiguredJev,
);

interface RowOptions {
  readonly id: string;
  readonly minute: number;
  readonly text: string;
  readonly author: "ada" | "grace" | "bot";
  readonly channel?: string;
  readonly kind?: "message" | "threadParent" | "threadReply";
  readonly replyTo?: string;
  readonly sourceThreadId?: string;
}

const archiveRow = ({
  id,
  minute,
  text,
  author,
  channel = HELP,
  kind = "message",
  replyTo,
  sourceThreadId,
}: RowOptions) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  provider: "discord" as const,
  sourceChannelId: channel,
  sourceChannelName: channel === HELP ? "help" : "standup",
  sourceMessageId: `S_${id}`,
  sourceThreadId: sourceThreadId ?? null,
  replyToSourceMessageId: replyTo === undefined ? null : `S_${replyTo}`,
  kind,
  authorId: `person-${author}`,
  plainText: text,
  createdAt: new Date(Date.UTC(2026, 8, 1, 9, minute)),
});

const seed = (provider: "discord" | "slack") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    jevCalls.length = 0;
    yield* db.chatImport.create({
      data: {
        id: IMPORT_ID,
        organizationId: REINTERSECT_ORG_ID,
        activeOrganizationId: REINTERSECT_ORG_ID,
        createdByMemberId: BRUNO_MEMBER_ID,
        provider,
        source: "oauth",
        messagesStatus: "completed",
        groups: {
          create: [
            {
              id: "group-help",
              name: "Help",
              emoji: "🛟",
              position: 0,
              confirmed: true,
              teamId: BRUNO_TEAM_ID,
            },
          ],
        },
      },
    });
    yield* db.chatImportPerson.createMany({
      data: [
        { id: "person-ada", importId: IMPORT_ID, sourceUserId: "U_ADA", displayName: "Ada" },
        { id: "person-grace", importId: IMPORT_ID, sourceUserId: "U_GRACE", displayName: "Grace" },
        {
          id: "person-bot",
          importId: IMPORT_ID,
          sourceUserId: "U_BOT",
          displayName: "Deploys",
          isBot: true,
        },
      ],
    });
    yield* db.chatImportChannel.createMany({
      data: [
        {
          importId: IMPORT_ID,
          sourceChannelId: HELP,
          name: "help",
          categoryName: "Support",
          groupId: "group-help",
        },
        {
          importId: IMPORT_ID,
          sourceChannelId: FOLD,
          name: "standup",
          decision: "fold",
          groupId: "group-help",
        },
      ],
    });
    yield* db.chatArchiveMessage.createMany({
      data: [
        archiveRow({ id: "q", minute: 0, author: "ada", text: "How do I rotate the deploy key?" }),
        archiveRow({ id: "a", minute: 1, author: "grace", text: "Settings, Keys", replyTo: "q" }),
        archiveRow({
          id: "t",
          minute: 2,
          author: "ada",
          text: "that worked, thanks",
          replyTo: "a",
        }),
        archiveRow({ id: "joke", minute: 3, author: "grace", text: "lol" }),
        archiveRow({ id: "same", minute: 4, author: "ada", text: "same", replyTo: "joke" }),
        archiveRow({
          id: "starter",
          minute: 5,
          author: "ada",
          kind: "threadParent",
          text: "Release 2.0 checklist",
          sourceThreadId: THREAD,
        }),
        archiveRow({
          id: "inThread",
          minute: 6,
          author: "grace",
          kind: "threadReply",
          text: "Docs are ready",
          sourceThreadId: THREAD,
        }),
        archiveRow({
          id: "attach",
          minute: 7,
          author: "grace",
          text: "I can take the changelog",
          replyTo: "starter",
        }),
        archiveRow({ id: "botNote", minute: 8, author: "bot", text: "Deployed" }),
        archiveRow({ id: "onBot", minute: 9, author: "ada", text: "nice", replyTo: "botNote" }),
        archiveRow({ id: "standup", minute: 10, author: "ada", text: "Yesterday", channel: FOLD }),
        archiveRow({
          id: "standupReply",
          minute: 11,
          author: "grace",
          text: "Same here",
          channel: FOLD,
          replyTo: "standup",
        }),
      ],
    });
  });

const chainColumns = Effect.flatMap(PrismaService, (db) =>
  db.chatArchiveMessage
    .findMany({
      where: { importId: IMPORT_ID },
      orderBy: { createdAt: "asc" },
      select: { id: true, chainThreadId: true, replyChainCheckedAt: true },
    })
    .pipe(
      Effect.map(
        Array.map(
          ({ id, chainThreadId, replyChainCheckedAt }) =>
            [id, chainThreadId, replyChainCheckedAt !== null] as const,
        ),
      ),
    ),
);

const scheduledJobs = Effect.flatMap(ChatImportSchedulingRecorder, (recorder) =>
  Effect.map(
    Ref.getAndSet(recorder, []),
    Array.map(({ job }) => job),
  ),
);

const classifiedEvents = Effect.flatMap(PosthogTest, (posthog) =>
  Effect.map(
    posthog.getCapturedEvents,
    Array.filter(({ event }) => event === "import_reply_chains_classified"),
  ),
);

const runJob = ChatImportClassifyReplyChains.run({ importId: IMPORT_ID }, Option.none());

describe("ChatImportClassifyReplyChains", () => {
  it.effect("asks Jev once per chain, writes the decisions, then schedules the follow-ups", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("discord");
      yield* runJob;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const events = yield* classifiedEvents;

      expect(jevCalls).toHaveLength(3);
      expect(yield* chainColumns).toEqual([
        ["q", "S_q", true],
        ["a", "S_q", false],
        ["t", "S_q", false],
        ["joke", null, true],
        ["same", null, false],
        ["starter", null, false],
        ["inThread", null, false],
        ["attach", THREAD, true],
        ["botNote", null, false],
        ["onBot", null, false],
        ["standup", null, false],
        ["standupReply", null, false],
      ]);
      expect(yield* scheduledJobs).toEqual(expect.arrayContaining(["indexArchive", "files"]));
      expect(imported.followUpsScheduledAt).not.toBeNull();
      expect(imported).toMatchObject({ threadsImported: 2, repliesImported: 4 });
      expect(Array.map(events, ({ properties }) => properties)).toEqual([
        expect.objectContaining({
          import_id: IMPORT_ID,
          provider: "discord",
          candidates: 3,
          accepted: 2,
          attached_to_threads: 1,
          failed: 0,
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never asks about a decided chain again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("discord");
      yield* runJob;
      const first = yield* chainColumns;

      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { followUpsScheduledAt: null },
      });
      yield* runJob;

      expect(jevCalls).toHaveLength(3);
      expect(yield* chainColumns).toEqual(first);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing once the follow-ups are scheduled", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("discord");
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { followUpsScheduledAt: new Date() },
      });
      yield* runJob;

      expect(jevCalls).toEqual([]);
      expect(yield* scheduledJobs).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves chains undecided and still indexes the archive when Jev is unavailable", () =>
    Effect.gen(function* () {
      yield* seed("discord");
      yield* runJob;

      const columns = yield* chainColumns;
      const events = yield* classifiedEvents;

      expect(
        Array.filter(columns, ([, chainThreadId, checked]) => chainThreadId !== null || checked),
      ).toEqual([]);
      expect(yield* scheduledJobs).toEqual(expect.arrayContaining(["indexArchive"]));
      expect(Array.map(events, ({ properties }) => properties)).toEqual([
        expect.objectContaining({ candidates: 3, accepted: 0, attached_to_threads: 0, failed: 3 }),
      ]);
    }).pipe(Effect.provide(unconfiguredLayer)),
  );

  it.effect("falls back to the follow-ups when the job runs out of attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("discord");
      yield* Option.getOrThrow(Option.fromNullable(ChatImportClassifyReplyChains.onFinalFailure))(
        { importId: IMPORT_ID },
        Cause.empty,
      );

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(jevCalls).toEqual([]);
      expect(imported.followUpsScheduledAt).not.toBeNull();
      expect(yield* scheduledJobs).toEqual(expect.arrayContaining(["indexArchive"]));
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("scheduleMessagesFollowUps", () => {
  it.effect("classifies a Discord import's reply chains before any promotion", () =>
    Effect.gen(function* () {
      yield* seed("discord");

      const result = yield* scheduleMessagesFollowUps({ importId: IMPORT_ID, provider: "discord" });

      expect(result).toEqual({ circles: 1 });
      expect(yield* scheduledJobs).toEqual(["classifyReplyChains"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("goes straight to the follow-ups for Slack and for Discord without open replies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("slack");
      yield* scheduleMessagesFollowUps({ importId: IMPORT_ID, provider: "slack" });
      const slack = yield* scheduledJobs;

      yield* db.chatArchiveMessage.updateMany({
        where: { importId: IMPORT_ID },
        data: { replyToSourceMessageId: null },
      });
      yield* scheduleMessagesFollowUps({ importId: IMPORT_ID, provider: "discord" });
      const quietDiscord = yield* scheduledJobs;

      expect(slack).toEqual(expect.arrayContaining(["indexArchive"]));
      expect(slack).not.toContain("classifyReplyChains");
      expect(quietDiscord).toEqual(expect.arrayContaining(["indexArchive"]));
      expect(quietDiscord).not.toContain("classifyReplyChains");
    }).pipe(Effect.provide(testLayer)),
  );
});
