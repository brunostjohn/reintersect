import type { LiveSchema, Transaction } from "@reintersect/database/zero";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { createTransactionLayer } from "@reintersect/effect/clientServices";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Cause, Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, ZeroPgLiteTestService } from "#__test__/index";
import { logTombstones } from "#mutations/circleChat/serverHooks";
import {
  circleChatClientMutators,
  circleChatSystemMutators,
  postClientMutators,
} from "#mutations/index";

const createConversation = Effect.fn("test.createConversation")(function* (title: string) {
  const postId = createId();
  const createdAt = Date.now();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: "all-hands",
      title: textDocument(title),
      content: textDocument("Kick-off notes"),
      createdAt,
      eventId: createUlid(createdAt),
    },
    ctx: BRUNO_CTX,
  });

  return postId;
});

const sendMessage = Effect.fn("test.sendMessage")(function* (postId?: string) {
  const id = createId();
  const createdAt = Date.now();

  yield* runMutator(circleChatClientMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("Shall we ship on Friday?"),
      postId,
      postSubscriberId: postId === undefined ? undefined : createId(),
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

interface ApplyPlacementsOptions {
  readonly requestKey: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly conversation: string;
}

const applyPlacements = ({ requestKey, messageIds, conversation }: ApplyPlacementsOptions) =>
  runMutator(circleChatSystemMutators.applyStructuring, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      requestKey,
      newConversations: [],
      placements: messageIds.map((messageId) => ({ messageId, conversation })),
      cardUpdates: [],
      phaseChanges: [],
    },
    ctx: BRUNO_CTX,
  });

interface PreLoggedRowOptions {
  readonly requestKey: string;
  readonly messageId: string;
  readonly outcome: "logged" | "failed";
}

const preLogPlacement = Effect.fn("test.preLogPlacement")(function* ({
  requestKey,
  messageId,
  outcome,
}: PreLoggedRowOptions) {
  const db = yield* PrismaService;

  yield* db.messagePlacementLog.create({
    data: {
      teamId: ALL_HANDS_TEAM_ID,
      messageId,
      requestKey,
      pass: "place",
      role: "primary",
      pipeline: "frontier",
      provider: "openrouter",
      model: "frontier-model",
      contractVersion: STRUCTURING_CONTRACT_VERSION,
      outcome,
      source: "structurer",
    },
  });
});

describe("[zero.server] circle chat server log through ServerZero", () => {
  it.effect(
    "records a system mutator's placement in the transaction that applies it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const target = yield* createConversation("Pricing");
        const messageId = yield* sendMessage();
        const requestKey = createId();

        yield* applyPlacements({ requestKey, messageIds: [messageId], conversation: target });

        expect(yield* db.messagePlacementLog.findMany({ where: { requestKey } })).toEqual([
          expect.objectContaining({
            teamId: ALL_HANDS_TEAM_ID,
            messageId,
            role: "primary",
            pass: "apply",
            pipeline: "structurer",
            provider: "structurer",
            source: "structurer",
            contractVersion: STRUCTURING_CONTRACT_VERSION,
            chosen: target,
            outcome: "applied",
            filing: "machine",
            actorId: null,
            correctionId: null,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "fills in the outcome of a pre-written logged row and leaves any other row alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const source = yield* createConversation("Launch plan");
        const target = yield* createConversation("Pricing");
        const pending = yield* sendMessage();
        const explicit = yield* sendMessage(source);
        const requestKey = createId();

        yield* preLogPlacement({ requestKey, messageId: pending, outcome: "logged" });
        yield* preLogPlacement({ requestKey, messageId: explicit, outcome: "failed" });
        yield* applyPlacements({
          requestKey,
          messageIds: [pending, explicit],
          conversation: target,
        });

        const rows = yield* db.messagePlacementLog.findMany({ where: { requestKey } });

        expect(rows).toHaveLength(2);
        expect(rows.find((row) => row.messageId === pending)).toMatchObject({
          outcome: "applied",
          filing: "machine",
          chosen: target,
          pass: "place",
          pipeline: "frontier",
          model: "frontier-model",
        });
        expect(rows.find((row) => row.messageId === explicit)).toMatchObject({
          outcome: "failed",
          filing: null,
          chosen: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes a person correction before its placement log",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const target = yield* createConversation("Pricing");
        const messageId = yield* sendMessage();
        const correctionId = createId();

        yield* runMutator(circleChatClientMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [messageId],
            toPostId: target,
            correctionId,
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.conversationCorrection.findUniqueOrThrow({ where: { id: correctionId } }),
        ).toMatchObject({
          teamId: ALL_HANDS_TEAM_ID,
          kind: "move",
          actorId: BRUNO_MEMBER_ID,
          messageIds: [messageId],
          toPostId: target,
        });
        expect(
          yield* db.messagePlacementLog.findMany({ where: { requestKey: correctionId } }),
        ).toEqual([
          expect.objectContaining({
            messageId,
            correctionId,
            pass: "correction",
            pipeline: "person",
            provider: "person",
            source: "person",
            outcome: "applied",
            filing: "corrected",
            chosen: target,
            actorId: BRUNO_MEMBER_ID,
            overridesPlacementId: null,
          }),
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "links a person move to the machine placement it overrides",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const machineTarget = yield* createConversation("Pricing");
        const personTarget = yield* createConversation("Launch plan");
        const messageId = yield* sendMessage();
        const requestKey = createId();
        const correctionId = createId();

        yield* applyPlacements({
          requestKey,
          messageIds: [messageId],
          conversation: machineTarget,
        });

        const machine = yield* db.messagePlacementLog.findFirstOrThrow({
          where: { requestKey, messageId },
        });

        yield* runMutator(circleChatClientMutators.moveMessages, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            messageIds: [messageId],
            toPostId: personTarget,
            correctionId,
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.messagePlacementLog.findFirstOrThrow({
            where: { requestKey: correctionId, messageId },
          }),
        ).toMatchObject({ provider: "person", overridesPlacementId: machine.id });
        expect(machine.overridesPlacementId).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "records the titles and the card revision a rename and a status override replace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const postId = yield* createConversation("Pricing");
        const renameId = createId();
        const statusId = createId();

        yield* db.conversationCard.update({ where: { id: postId }, data: { revision: 3 } });
        yield* runMutator(circleChatClientMutators.renameConversation, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            title: "Pricing for teams",
            correctionId: renameId,
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(circleChatClientMutators.setStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            postId,
            phase: "waiting",
            changeId: createId(),
            correctionId: statusId,
          },
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.conversationCorrection.findUniqueOrThrow({ where: { id: renameId } }),
        ).toMatchObject({
          kind: "rename",
          fromTitle: "Pricing",
          toTitle: "Pricing for teams",
          cardRevision: 3,
        });
        expect(
          yield* db.conversationCorrection.findUniqueOrThrow({ where: { id: statusId } }),
        ).toMatchObject({
          kind: "status_override",
          toPhase: "waiting",
          fromTitle: null,
          toTitle: null,
          cardRevision: 3,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "dies in a server transaction that has no server log instead of dropping the row",
    Effect.fn(
      function* () {
        const { db } = yield* ZeroPgLiteTestService;

        const exit = yield* Effect.promise(() =>
          db.transaction((tx) =>
            Effect.runPromiseExit(
              logTombstones({
                teamId: ALL_HANDS_TEAM_ID,
                kind: "message",
                entityIds: [createId()],
              }).pipe(
                Effect.provide(createTransactionLayer(tx as unknown as Transaction<LiveSchema>)),
              ),
            ),
          ),
        );

        expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
