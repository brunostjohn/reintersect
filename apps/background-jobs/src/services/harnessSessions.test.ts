import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { HarnessSessions } from "./harnessSessions";

const CONVERSATION_ID = "harness-session-store";
const TOOL_SPECS = [
  {
    name: "SearchReintersect",
    description: "Search the workspace.",
    inputSchema: { type: "object" },
  },
];

const TestLayer = HarnessSessions.Default.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const createConversation = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
    },
  });
});

const openSession = Effect.gen(function* () {
  const sessions = yield* HarnessSessions;

  yield* createConversation;

  return yield* sessions.create({
    conversationId: CONVERSATION_ID,
    instructions: "Work in the repository.",
    toolSpecs: TOOL_SPECS,
  });
});

describe("HarnessSessions", () => {
  it.effect("creates a session with frozen instructions and tool specs", () =>
    Effect.gen(function* () {
      const sessions = yield* HarnessSessions;

      yield* createConversation;

      expect(yield* sessions.load(CONVERSATION_ID)).toStrictEqual(Option.none());

      const created = yield* sessions.create({
        conversationId: CONVERSATION_ID,
        instructions: "Work in the repository.",
        toolSpecs: TOOL_SPECS,
      });
      const loaded = yield* sessions.load(CONVERSATION_ID);

      expect(created.harnessSessionId).toEqual(expect.any(String));
      expect(loaded).toStrictEqual(Option.some(created));
      expect(created).toMatchObject({
        instructions: "Work in the repository.",
        toolSpecs: TOOL_SPECS,
        resumeState: null,
        deliveredThrough: null,
        contextDigest: null,
        backupKey: null,
        backupAt: null,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("saves resume state and clears it with none", () =>
    Effect.gen(function* () {
      const sessions = yield* HarnessSessions;

      yield* openSession;
      yield* sessions.saveResumeState({
        conversationId: CONVERSATION_ID,
        resumeState: Option.some({ type: "resume-session", data: { claudeSessionId: "claude-1" } }),
      });

      const saved = yield* sessions.load(CONVERSATION_ID);

      expect(Option.map(saved, ({ resumeState }) => resumeState)).toStrictEqual(
        Option.some({ type: "resume-session", data: { claudeSessionId: "claude-1" } }),
      );

      yield* sessions.saveResumeState({
        conversationId: CONVERSATION_ID,
        resumeState: Option.none(),
      });

      const cleared = yield* sessions.load(CONVERSATION_ID);

      expect(Option.map(cleared, ({ resumeState }) => resumeState)).toStrictEqual(
        Option.some(null),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("advances the cursor and records the context digest", () =>
    Effect.gen(function* () {
      const sessions = yield* HarnessSessions;

      yield* openSession;
      yield* sessions.advanceCursor({
        conversationId: CONVERSATION_ID,
        deliveredThrough: "event-7",
      });
      yield* sessions.recordContextDigest({
        conversationId: CONVERSATION_ID,
        contextDigest: "digest-1",
      });

      const session = yield* sessions.load(CONVERSATION_ID);

      expect(
        Option.map(session, ({ deliveredThrough, contextDigest }) => ({
          deliveredThrough,
          contextDigest,
        })),
      ).toStrictEqual(Option.some({ deliveredThrough: "event-7", contextDigest: "digest-1" }));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("records a backup only while the session exists", () =>
    Effect.gen(function* () {
      const sessions = yield* HarnessSessions;

      const recordedAt = new Date("2026-09-30T12:00:00.000Z");

      const missing = yield* sessions.recordBackup({
        conversationId: CONVERSATION_ID,
        backupKey: "harness-sessions/org/conversation/revision-0.tar.gz",
        backupAt: recordedAt,
      });

      yield* openSession;

      const recorded = yield* sessions.recordBackup({
        conversationId: CONVERSATION_ID,
        backupKey: "harness-sessions/org/conversation/revision-1.tar.gz",
        backupAt: recordedAt,
      });
      const session = yield* sessions.load(CONVERSATION_ID);

      expect(missing).toBe(false);
      expect(recorded).toBe(true);
      expect(
        Option.map(session, ({ backupKey, backupAt }) => ({ backupKey, backupAt })),
      ).toStrictEqual(
        Option.some({
          backupKey: "harness-sessions/org/conversation/revision-1.tar.gz",
          backupAt: recordedAt,
        }),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("starts fresh while keeping the cursor and the frozen instructions and tools", () =>
    Effect.gen(function* () {
      const sessions = yield* HarnessSessions;

      const first = yield* openSession;

      yield* sessions.saveResumeState({
        conversationId: CONVERSATION_ID,
        resumeState: Option.some({ type: "resume-session", data: { claudeSessionId: "claude-1" } }),
      });
      yield* sessions.advanceCursor({
        conversationId: CONVERSATION_ID,
        deliveredThrough: "event-7",
      });
      yield* sessions.recordContextDigest({
        conversationId: CONVERSATION_ID,
        contextDigest: "digest-1",
      });
      yield* sessions.recordBackup({
        conversationId: CONVERSATION_ID,
        backupKey: "harness-sessions/org/conversation/revision-1.tar.gz",
        backupAt: new Date("2026-09-30T12:00:00.000Z"),
      });
      yield* sessions.startFresh(CONVERSATION_ID);

      const once = yield* sessions.load(CONVERSATION_ID);

      yield* sessions.startFresh(CONVERSATION_ID);

      const twice = yield* sessions.load(CONVERSATION_ID);

      for (const session of [once, twice]) {
        expect(Option.getOrThrow(session)).toMatchObject({
          conversationId: CONVERSATION_ID,
          instructions: "Work in the repository.",
          toolSpecs: TOOL_SPECS,
          deliveredThrough: "event-7",
          resumeState: null,
          contextDigest: null,
          backupKey: null,
          backupAt: null,
        });
        expect(Option.getOrThrow(session).harnessSessionId).not.toBe(first.harnessSessionId);
      }
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("starting fresh without a session leaves nothing behind", () =>
    Effect.gen(function* () {
      const sessions = yield* HarnessSessions;

      yield* createConversation;
      yield* sessions.startFresh(CONVERSATION_ID);

      expect(yield* sessions.load(CONVERSATION_ID)).toStrictEqual(Option.none());
    }).pipe(Effect.provide(TestLayer)),
  );
});
