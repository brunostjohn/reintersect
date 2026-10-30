import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Cause, Effect, Either, Layer, Logger, Option, Redacted, Schema } from "effect";
import { vi } from "vitest";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportSlackMaterializeDmPair } from "#jobs/chatImportSlackMaterializeDmPair";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

vi.mock("#dmExtras/importHistory", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    holdDmHistoryCursor: () => EffectModule.void,
    runImportedDmHistory: () => EffectModule.void,
  };
});

const IMPORT_ID = "slack-import-dm-pair-job";

const PAYLOAD = { importId: IMPORT_ID, fromSourceUserId: "U1", toSourceUserId: "U2" };

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  BackgroundJobsTestLayer,
  RedisTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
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

const createMember = Effect.fn("test.createDmPairMember")(function* (name: string) {
  const db = yield* PrismaService;

  yield* db.user.create({
    data: { id: `${name}-user`, email: `${name}@dm-pair.test`, emailVerified: true, name },
  });

  return yield* db.member.create({
    data: {
      id: `${name}-member`,
      organizationId: REINTERSECT_ORG_ID,
      userId: `${name}-user`,
      role: "member",
    },
  });
});

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  const ada = yield* createMember("ada");
  const grace = yield* createMember("grace");

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
      people: {
        create: [
          { sourceUserId: "U1", displayName: "Ada", matchedMemberId: ada.id },
          { sourceUserId: "U2", displayName: "Grace", matchedMemberId: grace.id },
        ],
      },
    },
  });
  yield* db.chatImportDirectMessage.createMany({
    data: Array.map(["Hi Grace", "Hi Ada"], (text, index) => ({
      id: `sdm_job_${index}`,
      importId: IMPORT_ID,
      sourceDmId: "D1",
      fromSourceUserId: index === 0 ? "U1" : "U2",
      toSourceUserId: index === 0 ? "U2" : "U1",
      sourceMessageId: `${1_757_462_400 + index * 60}.000100`,
      content: textDocument(text),
      plainText: text,
      reactions: [],
      createdAt: new Date(Date.UTC(2026, 8, 10, 9, index)),
    })),
  });

  return { ada, grace };
});

describe("ChatImportSlackMaterializeDmPair", () => {
  it.effect("materializes the pair named by the payload", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada, grace } = yield* seed;

      yield* ChatImportSlackMaterializeDmPair.run(PAYLOAD, Option.none());

      const messages = yield* db.memberChatMessage.findMany({
        where: { OR: [{ fromMemberId: ada.id }, { toMemberId: ada.id }] },
        orderBy: { createdAt: "asc" },
        select: { fromMemberId: true, toMemberId: true },
      });

      expect(messages).toEqual([
        { fromMemberId: ada.id, toMemberId: grace.id },
        { fromMemberId: grace.id, toMemberId: ada.id },
      ]);
      expect(
        yield* db.chatImport.findUniqueOrThrow({
          where: { id: IMPORT_ID },
          select: { dmMessagesImported: true, dmConversationsImported: true },
        }),
      ).toEqual({ dmMessagesImported: 2, dmConversationsImported: 1 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("logs the import and pair after the final attempt fails", () => {
    const logs: CapturedLog[] = [];

    return Effect.gen(function* () {
      yield* ChatImportSlackMaterializeDmPair.onFinalFailure?.(
        PAYLOAD,
        Cause.die(new Error("Transaction already closed")),
      ) ?? Effect.void;

      expect(logs).toEqual([
        {
          level: "WARN",
          message: [
            "Slack DM pair materialization exhausted its attempts",
            { importId: IMPORT_ID, fromSourceUserId: "U1", toSourceUserId: "U2" },
          ],
        },
      ]);
    }).pipe(Effect.provide(Layer.merge(captureLogs(logs), testLayer)));
  });

  it("rejects a payload without both people of the pair", () => {
    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(ChatImportSlackMaterializeDmPair.payload)({
          importId: IMPORT_ID,
          fromSourceUserId: "U1",
        }),
      ),
    ).toBe(true);
  });
});
