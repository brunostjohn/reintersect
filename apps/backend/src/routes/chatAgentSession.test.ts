import type { ConversationType } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { HarnessSessions } from "@reintersect/background-jobs/services";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { S3DeleteCause, S3Error } from "@reintersect/effect/errors";
import { RedisClientService, S3Service } from "@reintersect/effect/services";
import { PosthogTest, RedisTestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { resetAgentSession } from "#routes/chatAgentSession";

const BACKUP_KEY = "harness-sessions/org/conversation/revision-1.tar.gz";
const TOOL_SPECS = [
  { name: "SearchReintersect", description: "Search the workspace.", inputSchema: {} },
];

const paidAs = (memberId: string, userId: string) =>
  new Paid({
    paid: true,
    org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: memberId,
      role: "member",
      userId,
      organizationId: REINTERSECT_ORG_ID,
      createdAt: new Date(0),
    },
    session: { userId, activeOrganizationId: REINTERSECT_ORG_ID },
    user: { id: userId, email: `${userId}@example.com` },
  });

const OWNER = paidAs(BRUNO_MEMBER_ID, BRUNO_USER_ID);
const EDITOR = paidAs(FABIA_MEMBER_ID, FABIA_USER_ID);
const READER = paidAs(AUSTIN_MEMBER_ID, AUSTIN_USER_ID);

interface StorageDeletion {
  readonly key: string;
  readonly rowStillPointedAtIt: boolean;
}

const storage = (failing = false) => {
  const deletions: StorageDeletion[] = [];
  const deleteFailure = new S3Error({ cause: new S3DeleteCause({ originalError: Option.none() }) });
  const layer = Layer.effect(
    S3Service,
    Effect.map(
      PrismaService,
      (db) =>
        ({
          deleteAgentAttachment: (key: string) =>
            db.memberAgentConversationHarnessSession.count({ where: { backupKey: key } }).pipe(
              Effect.orDie,
              Effect.tap((rows) =>
                Effect.sync(() => deletions.push({ key, rowStillPointedAtIt: rows > 0 })),
              ),
              Effect.zipRight(failing ? Effect.fail(deleteFailure) : Effect.void),
            ),
        }) as unknown as S3Service,
    ),
  );

  return { deletions, layer };
};

const testLayer = (s3: ReturnType<typeof storage>) =>
  Layer.mergeAll(HarnessSessions.Default, s3.layer, RedisTestLayer).pipe(
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
  );

interface SeedOptions {
  readonly conversationType?: ConversationType;
  readonly backupKey?: string | null;
}

const seedSession = Effect.fn("test.seedSession")(function* ({
  conversationType = "claudeCode",
  backupKey = BACKUP_KEY,
}: SeedOptions = {}) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType,
      sharedWithMembers: {
        create: [
          { memberId: FABIA_MEMBER_ID, permission: "readWrite" },
          { memberId: AUSTIN_MEMBER_ID, permission: "read" },
        ],
      },
    },
    select: { id: true },
  });
  const session = yield* db.memberAgentConversationHarnessSession.create({
    data: {
      conversationId: conversation.id,
      instructions: "Work in the repository.",
      toolSpecs: TOOL_SPECS,
      resumeState: { type: "resume-session", data: { claudeSessionId: "claude-1" } },
      deliveredThrough: "event-7",
      contextDigest: "digest-1",
      backupKey,
      backupAt: backupKey === null ? null : new Date("2026-09-30T12:00:00.000Z"),
    },
  });

  return { conversationId: conversation.id, harnessSessionId: session.harnessSessionId };
});

const loadSession = (conversationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationHarnessSession.findUniqueOrThrow({ where: { conversationId } }),
  );

const resetEvents = Effect.map(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.flatten,
  Effect.map((events) => events.filter(({ event }) => event === "agent_harness_session_reset")),
);

describe("reset agent session", () => {
  it.effect(
    "deletes the backup before starting fresh and keeps the cursor and frozen tools",
    () => {
      const s3 = storage();

      return Effect.gen(function* () {
        const redis = yield* RedisClientService;

        const { conversationId, harnessSessionId } = yield* seedSession();

        yield* resetAgentSession(conversationId);

        const session = yield* loadSession(conversationId);

        expect(s3.deletions).toStrictEqual([{ key: BACKUP_KEY, rowStillPointedAtIt: true }]);
        expect(session).toMatchObject({
          instructions: "Work in the repository.",
          toolSpecs: TOOL_SPECS,
          deliveredThrough: "event-7",
          resumeState: null,
          contextDigest: null,
          backupKey: null,
          backupAt: null,
        });
        expect(session.harnessSessionId).not.toBe(harnessSessionId);
        expect(yield* redis.synchronizedMutex(conversationId).isLocked).toBe(false);
        expect(yield* resetEvents).toMatchObject([
          {
            distinctId: BRUNO_USER_ID,
            properties: {
              conversation_id: conversationId,
              agent_kind: "claudeCode",
              reason: "backup_unreadable",
            },
          },
        ]);
      }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(testLayer(s3)));
    },
  );

  it.effect("is idempotent and records one reset", () => {
    const s3 = storage();

    return Effect.gen(function* () {
      const { conversationId } = yield* seedSession();

      yield* resetAgentSession(conversationId);
      yield* resetAgentSession(conversationId);

      expect(s3.deletions).toHaveLength(1);
      expect(yield* loadSession(conversationId)).toMatchObject({
        deliveredThrough: "event-7",
        resumeState: null,
        backupKey: null,
      });
      expect(yield* resetEvents).toHaveLength(1);
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(testLayer(s3)));
  });

  it.effect("resets a Codex session that has no backup without touching storage", () => {
    const s3 = storage();

    return Effect.gen(function* () {
      const { conversationId } = yield* seedSession({
        conversationType: "codex",
        backupKey: null,
      });

      yield* resetAgentSession(conversationId);

      expect(s3.deletions).toStrictEqual([]);
      expect(yield* loadSession(conversationId)).toMatchObject({
        deliveredThrough: "event-7",
        resumeState: null,
      });
      expect(yield* resetEvents).toMatchObject([
        { properties: { agent_kind: "codex", reason: "backup_missing" } },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(testLayer(s3)));
  });

  it.effect("lets a member with an edit share start fresh", () => {
    const s3 = storage();

    return Effect.gen(function* () {
      const { conversationId } = yield* seedSession();

      yield* resetAgentSession(conversationId);

      expect(yield* loadSession(conversationId)).toMatchObject({ backupKey: null });
    }).pipe(Effect.provideService(CurrentPaid, EDITOR), Effect.provide(testLayer(s3)));
  });

  it.effect("hides the conversation from a member who can only read it", () => {
    const s3 = storage();

    return Effect.gen(function* () {
      const { conversationId, harnessSessionId } = yield* seedSession();

      const error = yield* resetAgentSession(conversationId).pipe(Effect.flip);

      expect(error._tag).toBe("NotFoundError");
      expect(s3.deletions).toStrictEqual([]);
      expect(yield* loadSession(conversationId)).toMatchObject({
        harnessSessionId,
        backupKey: BACKUP_KEY,
      });
    }).pipe(Effect.provideService(CurrentPaid, READER), Effect.provide(testLayer(s3)));
  });

  it.effect("refuses a Reintersect agent conversation", () => {
    const s3 = storage();

    return Effect.gen(function* () {
      const { conversationId } = yield* seedSession({ conversationType: "reintersect" });

      const error = yield* resetAgentSession(conversationId).pipe(Effect.flip);

      expect(error._tag).toBe("NotAllowedError");
      expect(s3.deletions).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(testLayer(s3)));
  });

  it.live(
    "refuses while a reply holds the generation lock",
    () => {
      const s3 = storage();

      return Effect.gen(function* () {
        const redis = yield* RedisClientService;

        const { conversationId, harnessSessionId } = yield* seedSession();
        const mutex = redis.synchronizedMutex(conversationId);

        yield* mutex.unsafeLock;

        const error = yield* resetAgentSession(conversationId).pipe(Effect.flip);

        yield* mutex.unlock;

        expect(error).toMatchObject({ _tag: "NotAllowedError" });
        expect(s3.deletions).toStrictEqual([]);
        expect(yield* loadSession(conversationId)).toMatchObject({
          harnessSessionId,
          backupKey: BACKUP_KEY,
        });
      }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(testLayer(s3)));
    },
    20_000,
  );

  it.effect("leaves the session untouched when the backup cannot be deleted", () => {
    const s3 = storage(true);

    return Effect.gen(function* () {
      const { conversationId, harnessSessionId } = yield* seedSession();

      const error = yield* resetAgentSession(conversationId).pipe(Effect.flip);

      expect(error._tag).toBe("GenericError");
      expect(yield* loadSession(conversationId)).toMatchObject({
        harnessSessionId,
        deliveredThrough: "event-7",
        backupKey: BACKUP_KEY,
      });
      expect(yield* resetEvents).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(testLayer(s3)));
  });

  it.effect("still starts fresh when analytics delivery fails", () => {
    const s3 = storage();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { conversationId } = yield* seedSession();

      yield* posthog.failCaptures;
      yield* resetAgentSession(conversationId);

      expect(yield* loadSession(conversationId)).toMatchObject({ backupKey: null });
    }).pipe(Effect.provideService(CurrentPaid, OWNER), Effect.provide(testLayer(s3)));
  });
});
