import type { ChatImportTrackStatus } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Cause,
  ConfigProvider,
  Effect,
  Either,
  Layer,
  Option,
  Redacted,
  Schema,
  Stream,
  TestClock,
} from "effect";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";
import { AddJobError } from "#exports/errors/index";
import { ChatImportSlackProbeActivity } from "#jobs/chatImportSlackProbeActivity";

const IMPORT_ID = "slack-import-probe-job";

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const slackLayer = Layer.succeed(
  Slack,
  Slack.make({
    ...makeSlackStub(),
    authorizeUrl: () => "",
    exchangeCode: unexpected,
    revokeToken: unexpected,
    teamInfo: unexpected,
    listConversations: () => Stream.dieMessage("Unexpected Slack call"),
    listConversationMembers: unexpected,
    listUsers: () => Stream.dieMessage("Unexpected Slack call"),
    listEmoji: unexpected,
    listBookmarks: unexpected,
    listPins: unexpected,
    postMessage: unexpected,
    searchMessages: () =>
      Effect.succeed({
        total: 4,
        newestTs: Option.none(),
        matches: [],
        nextCursor: Option.none(),
      }),
    downloadPrivateFile: unexpected,
    downloadImage: unexpected,
  }),
);

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  EncryptionLayer,
  ChatImportSchedulingTest,
  slackLayer,
);

const seed = Effect.fn("test.seedProbeJob")(function* (probeStatus: ChatImportTrackStatus) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  const tokenEnvelope = yield* encryption.encryptChatImportToken({
    importId: IMPORT_ID,
    token: Redacted.make("xoxp-probe-job"),
  });

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      probeStatus,
      private: { create: { tokenEnvelope, tokenScopes: "channels:read,search:read" } },
      channels: {
        create: {
          sourceChannelId: "C1",
          name: "general",
          activityProbeQueuedAt: new Date("2026-09-24T11:00:00.000Z"),
        },
      },
    },
  });
});

const loadImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.chatImport.findUniqueOrThrow({
    where: { id: IMPORT_ID },
    include: { channels: true },
  });
});

describe("ChatImportSlackProbeActivity", () => {
  it.effect("probes the queued channels of the import", () =>
    Effect.gen(function* () {
      yield* seed("queued");
      yield* ChatImportSlackProbeActivity.run({ importId: IMPORT_ID }, Option.none()).pipe(
        Effect.raceFirst(
          TestClock.adjust("1 second").pipe(Effect.zipRight(Effect.yieldNow()), Effect.forever),
        ),
      );

      const imported = yield* loadImport;

      expect(imported.probeStatus).toBe("completed");
      expect(imported.channels[0]).toMatchObject({
        recentMessageCount: 4,
        sampledMessageCount: 0,
      });
      expect(imported.channels[0]?.activityCoveredSince).toBeInstanceOf(Date);
      expect(imported.channels[0]?.activityProbedAt).toBeInstanceOf(Date);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails only the probe track after the final attempt", () =>
    Effect.gen(function* () {
      yield* seed("running");
      yield* ChatImportSlackProbeActivity.onFinalFailure?.(
        { importId: IMPORT_ID },
        Cause.fail(
          new AddJobError({ jobId: "chat-import-probe-activity", originalError: Option.none() }),
        ),
      ) ?? Effect.void;

      const imported = yield* loadImport;

      expect(imported).toMatchObject({
        status: "active",
        failureCode: null,
        probeStatus: "failed",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it("rejects a payload without an import", () => {
    expect(
      Either.isLeft(Schema.decodeUnknownEither(ChatImportSlackProbeActivity.payload)({})),
    ).toBe(true);
  });
});
