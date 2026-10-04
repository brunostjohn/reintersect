import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SlackApiError, SlackHttpStatusCause } from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3TestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import {
  Array,
  Cause,
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Layer,
  Logger,
  Option,
  Redacted,
  Ref,
  Stream,
} from "effect";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportFinalize } from "#jobs/chatImportFinalize";

const IMPORT_ID = "slack-import-finalize";

class RevokedTokens extends Context.Tag("test/RevokedTokens")<
  RevokedTokens,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const slackLayer = (revokeFails: boolean) =>
  Layer.effect(
    Slack,
    Effect.gen(function* () {
      const revoked = yield* RevokedTokens;

      return Slack.make({
        ...makeSlackStub(),
        authorizeUrl: () => "",
        exchangeCode: unexpected,
        revokeToken: (token) =>
          Ref.update(revoked, Array.append(Redacted.value(token))).pipe(
            Effect.zipRight(
              Effect.when(
                Effect.fail(
                  new SlackApiError({
                    operation: "authRevoke",
                    cause: new SlackHttpStatusCause({ status: 500 }),
                  }),
                ),
                () => revokeFails,
              ),
            ),
            Effect.asVoid,
          ),
        teamInfo: unexpected,
        listConversations: () => Stream.dieMessage("Unexpected Slack call"),
        listConversationMembers: unexpected,
        listUsers: () => Stream.dieMessage("Unexpected Slack call"),
        listEmoji: unexpected,
        listBookmarks: unexpected,
        searchMessages: unexpected,
        listPins: unexpected,
        postMessage: unexpected,
        downloadPrivateFile: unexpected,
        downloadImage: unexpected,
      });
    }),
  ).pipe(Layer.provideMerge(Layer.effect(RevokedTokens, Ref.make<ReadonlyArray<string>>([]))));

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = (revokeFails = false) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    EncryptionLayer,
    slackLayer(revokeFails),
    ChatImportSchedulingTest,
    S3TestLayer,
  );

const seed = Effect.fn("test.seedFinalize")(function* (status: "active" | "cancelled" | "failed") {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const tokenEnvelope = yield* encryption.encryptChatImportToken({
    importId: IMPORT_ID,
    token: Redacted.make("xoxp-finalize"),
  });

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: status === "cancelled" ? null : REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      status,
      snapshotStatus: "completed",
      proposalStatus: "completed",
      messagesStatus: "completed",
      filesStatus: "completed",
      messagesImported: 1,
      private: { create: { tokenEnvelope } },
      groups: {
        create: {
          id: "finalize-group",
          name: "General",
          emoji: "💬",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      },
    },
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: "sam_finalize",
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      teamId: BRUNO_TEAM_ID,
      sourceChannelId: "C1",
      provider: "slack" as const,
      sourceChannelName: "general",
      sourceMessageId: "1.1",
      kind: "threadParent",
      plainText: "Thread",
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    },
  });
});

const finalize = (reason: "completed" | "cancelled" | "idle") =>
  ChatImportFinalize.run({ importId: IMPORT_ID, reason }, Option.none());

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID }, include: { private: true } }),
);

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

describe("ChatImportFinalize", () => {
  it.effect("waits for promotion, then revokes the token and completes the import once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const revoked = yield* RevokedTokens;

      yield* seed("active");
      yield* finalize("completed");

      expect((yield* loadImport).status).toBe("active");
      expect(yield* Ref.get(revoked)).toEqual([]);

      yield* db.chatImportGroup.update({
        where: { id: "finalize-group" },
        data: { promotionCompletedAt: new Date() },
      });
      yield* finalize("completed");
      yield* finalize("completed");

      const imported = yield* loadImport;

      expect(imported).toMatchObject({
        status: "completed",
        wizardStep: "done",
        activeOrganizationId: null,
      });
      expect(imported.completedAt).not.toBeNull();
      expect(imported.tokenRevokedAt).not.toBeNull();
      expect(imported.private?.tokenEnvelope).toBeNull();
      expect(yield* Ref.get(revoked)).toEqual(["xoxp-finalize"]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("waits for the memory seed before completing the import", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed("active");
      yield* db.chatImportGroup.update({
        where: { id: "finalize-group" },
        data: { promotionCompletedAt: new Date() },
      });
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { memoryStatus: "running" } });
      yield* finalize("completed");

      expect((yield* loadImport).status).toBe("active");

      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { memoryStatus: "completed" },
      });
      yield* finalize("completed");

      expect((yield* loadImport).status).toBe("completed");
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("finishes a cancelled import even when Slack cannot revoke the token", () =>
    Effect.gen(function* () {
      const revoked = yield* RevokedTokens;

      yield* seed("cancelled");
      yield* finalize("cancelled");
      yield* finalize("cancelled");

      const imported = yield* loadImport;

      expect(imported.status).toBe("cancelled");
      expect(imported.private?.tokenEnvelope).toBeNull();
      expect(yield* Ref.get(revoked)).toEqual(["xoxp-finalize"]);
    }).pipe(Effect.provide(testLayer(true))),
  );

  it.effect("closes an idle failed import and keeps it failed", () =>
    Effect.gen(function* () {
      const revoked = yield* RevokedTokens;

      yield* seed("failed");
      yield* finalize("completed");

      expect((yield* loadImport).activeOrganizationId).toBe(REINTERSECT_ORG_ID);

      yield* finalize("idle");
      yield* finalize("idle");

      const imported = yield* loadImport;

      expect(imported).toMatchObject({ status: "failed", activeOrganizationId: null });
      expect(imported.private?.tokenEnvelope).toBeNull();
      expect(yield* Ref.get(revoked)).toEqual(["xoxp-finalize"]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("cancels a failed import", () =>
    Effect.gen(function* () {
      yield* seed("failed");
      yield* finalize("cancelled");

      const imported = yield* loadImport;

      expect(imported).toMatchObject({ status: "cancelled", activeOrganizationId: null });
      expect(imported.private?.tokenEnvelope).toBeNull();
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("logs a final failure and leaves the settled import for the sweep to finalize", () =>
    Effect.gen(function* () {
      const revoked = yield* RevokedTokens;

      const logs: CapturedLog[] = [];
      const payload = { importId: IMPORT_ID, reason: "completed" as const };

      yield* seed("active");

      const exit = yield* Effect.exit(
        (ChatImportFinalize.onFinalFailure?.(payload, Cause.die("boom")) ?? Effect.void).pipe(
          Effect.provide(captureLogs(logs)),
        ),
      );
      const imported = yield* loadImport;

      expect(exit).toStrictEqual(Exit.void);
      expect(logs).toEqual([{ level: "WARN", message: [expect.any(String), payload] }]);
      expect(imported).toMatchObject({
        status: "active",
        activeOrganizationId: REINTERSECT_ORG_ID,
        messagesStatus: "completed",
        filesStatus: "completed",
      });
      expect(imported.private?.tokenEnvelope).not.toBeNull();
      expect(yield* Ref.get(revoked)).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );
});
