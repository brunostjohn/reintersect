import { describe, expect, it } from "@effect/vitest";
import { ZipEntryTooLargeError } from "@reintersect/chat-import/zip";
import { PrismaService } from "@reintersect/database";
import {
  GetFileCause,
  S3Error,
  SlackApiError,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackRequestCause,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { ExportDecodeError } from "@reintersect/slack-export";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { ConfigProvider, Effect, Exit, Layer, Option, Redacted, TestClock } from "effect";
import {
  ChatImportTokenMissingError,
  failImport,
  failureCodeFor,
  importToken,
  loadActiveImport,
  transitionTrack,
} from "#chatImport/runState";

const IMPORT_ID = "chat-import-run-state";

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), EncryptionLayer);

const createImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      snapshotStatus: "queued",
    },
  });
});

describe("slack import run state", () => {
  it.effect("loads only active imports", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createImport;

      expect(Option.isSome(yield* loadActiveImport(IMPORT_ID))).toBe(true);

      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { status: "cancelled", activeOrganizationId: null },
      });

      expect(Option.isNone(yield* loadActiveImport(IMPORT_ID))).toBe(true);
      expect(Option.isNone(yield* loadActiveImport("missing-import"))).toBe(true);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("flips a track only from the expected statuses", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* createImport;

      const first = yield* transitionTrack({
        importId: IMPORT_ID,
        track: "snapshot",
        from: ["idle", "queued"],
        to: "running",
      });
      const second = yield* transitionTrack({
        importId: IMPORT_ID,
        track: "snapshot",
        from: ["idle", "queued"],
        to: "running",
      });
      const other = yield* transitionTrack({
        importId: IMPORT_ID,
        track: "files",
        from: ["idle"],
        to: "running",
      });
      const row = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect([first, second, other]).toEqual([true, false, true]);
      expect(row.snapshotStatus).toBe("running");
      expect(row.filesStatus).toBe("running");
      expect(row.proposalStatus).toBe("idle");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the import once and captures one failure event", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* createImport;

      const first = yield* failImport({
        importId: IMPORT_ID,
        stage: "snapshot",
        code: "authRevoked",
        track: "snapshot",
      });
      const second = yield* failImport({
        importId: IMPORT_ID,
        stage: "files",
        code: "internal",
        track: "files",
      });
      const row = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_failed",
      );
      const transitioned = yield* transitionTrack({
        importId: IMPORT_ID,
        track: "files",
        from: ["idle"],
        to: "running",
      });

      expect([first, second, transitioned]).toEqual([true, false, false]);
      expect(row).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "authRevoked",
        snapshotStatus: "failed",
        filesStatus: "idle",
      });
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: IMPORT_ID,
        provider: "slack",
        stage: "snapshot",
        reason: "auth_revoked",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("captures a second failure after the import was retried", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* createImport;
      yield* TestClock.setTime(1000);
      yield* failImport({ importId: IMPORT_ID, stage: "snapshot", code: "providerUnavailable" });
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { status: "active" } });
      yield* TestClock.setTime(2000);
      yield* failImport({ importId: IMPORT_ID, stage: "snapshot", code: "providerUnavailable" });

      const insertIds = (yield* posthog.getCapturedEvents)
        .filter(({ event }) => event === "import_failed")
        .map(({ properties }) => properties?.$insert_id);

      expect(insertIds).toEqual([
        `chat-import-failed-${IMPORT_ID}-snapshot-1000`,
        `chat-import-failed-${IMPORT_ID}-snapshot-2000`,
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("decrypts the stored token and reports a missing one", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const encryption = yield* AgentEnvironmentEncryption;

      yield* createImport;

      const missing = yield* Effect.exit(importToken(IMPORT_ID));
      const envelope = yield* encryption.encryptChatImportToken({
        importId: IMPORT_ID,
        token: Redacted.make("xoxp-run-state"),
      });

      yield* db.chatImportPrivate.create({
        data: { importId: IMPORT_ID, tokenEnvelope: envelope },
      });

      const token = yield* importToken(IMPORT_ID);

      expect(missing).toStrictEqual(
        Exit.fail(new ChatImportTokenMissingError({ importId: IMPORT_ID })),
      );
      expect(Redacted.value(token)).toBe("xoxp-run-state");
    }).pipe(Effect.provide(testLayer)),
  );

  it("maps failures to closed failure codes", () => {
    expect(
      [
        new SlackTokenInvalidError({ operation: "teamInfo", code: "token_revoked" }),
        new ChatImportTokenMissingError({ importId: IMPORT_ID }),
        new SlackRateLimitedError({ operation: "usersList", retryAfterMs: 120_000 }),
        new SlackApiError({
          operation: "teamInfo",
          cause: new SlackPlatformCause({ code: "missing_scope" }),
        }),
        new SlackApiError({
          operation: "teamInfo",
          cause: new SlackRequestCause({ message: "socket closed" }),
        }),
        new S3Error({ cause: new GetFileCause({ message: "unavailable" }) }),
        new ZipEntryTooLargeError({ entryName: "a.json", maxBytes: 1, sizeBytes: 2 }),
        new ExportDecodeError({ entryName: "a.json", message: "bad" }),
        new Error("boom"),
      ].map(failureCodeFor),
    ).toEqual([
      "authRevoked",
      "authRevoked",
      "rateLimited",
      "scopeMissing",
      "providerUnavailable",
      "storageUnavailable",
      "exportTooLarge",
      "exportInvalid",
      "internal",
    ]);
  });
});
