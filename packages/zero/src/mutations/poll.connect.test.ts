import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { documentNode, makePollNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runMutator } from "#__test__/index";
import { postClientMutators } from "#mutations/index";
import { pollClientMutators } from "#mutations/poll";

const CREATED_AT = 1_800_000_000_000;
const FUTURE_DEADLINE = 4_000_000_000_000;

const READ_ONLY = Exit.fail(new ConnectCircleReadOnlyError());

const connectAllHandsAsPeer = Effect.fn("test.connectAllHandsAsPeer")(function* (
  status: "active" | "disconnected",
) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status,
      teamId: ALL_HANDS_TEAM_ID,
      displayName: "Acme",
    },
  });
});

const publishPoll = Effect.fn("test.publishPoll")(function* () {
  const pollId = createId();
  const optionIds = [createId(), createId()];

  yield* runMutator(postClientMutators.create, {
    args: {
      id: createId(),
      teamSlug: "all-hands",
      title: textDocument("Shipping poll"),
      content: documentNode([
        makePollNode({
          id: pollId,
          question: "When should we ship?",
          options: optionIds.map((id, index) => ({ id, label: `Day ${index + 1}` })),
          allowMultiple: false,
          closesAt: null,
          published: false,
        }),
      ]),
      createdAt: CREATED_AT,
      eventId: createUlid(CREATED_AT),
    },
    ctx: BRUNO_CTX,
  });

  return { pollId, optionIds };
});

describe("[zero.client] poll writes in connected circles", () => {
  it.effect("refuses every poll write in a disconnected peer circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { pollId, optionIds } = yield* publishPoll();

      yield* connectAllHandsAsPeer("disconnected");

      const results = yield* Effect.all({
        setResponse: runMutator(pollClientMutators.setResponse, {
          args: { pollId, optionIds: optionIds.slice(0, 1) },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit),
        setDeadline: runMutator(pollClientMutators.setDeadline, {
          args: { pollId, closesAt: FUTURE_DEADLINE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        close: runMutator(pollClientMutators.close, { args: { pollId }, ctx: BRUNO_CTX }).pipe(
          Effect.exit,
        ),
        reopen: runMutator(pollClientMutators.reopen, {
          args: { pollId, closesAt: null },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
      });

      expect(results).toStrictEqual({
        setResponse: READ_ONLY,
        setDeadline: READ_ONLY,
        close: READ_ONLY,
        reopen: READ_ONLY,
      });
      expect(yield* db.pollVote.count({ where: { pollId } })).toBe(0);
      expect(yield* db.poll.findUniqueOrThrow({ where: { id: pollId } })).toMatchObject({
        closesAt: null,
        closedAt: null,
        firstVotedAt: null,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps every poll write available in an active peer circle", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { pollId, optionIds } = yield* publishPoll();

      yield* connectAllHandsAsPeer("active");

      const results = yield* Effect.all({
        setResponse: runMutator(pollClientMutators.setResponse, {
          args: { pollId, optionIds: optionIds.slice(0, 1) },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit),
        setDeadline: runMutator(pollClientMutators.setDeadline, {
          args: { pollId, closesAt: FUTURE_DEADLINE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
        close: runMutator(pollClientMutators.close, { args: { pollId }, ctx: BRUNO_CTX }).pipe(
          Effect.exit,
        ),
        reopen: runMutator(pollClientMutators.reopen, {
          args: { pollId, closesAt: null },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit),
      });

      expect(results).toStrictEqual({
        setResponse: Exit.succeed(undefined),
        setDeadline: Exit.succeed(undefined),
        close: Exit.succeed(undefined),
        reopen: Exit.succeed(undefined),
      });
      expect(yield* db.pollVote.count({ where: { pollId } })).toBe(1);
      expect(yield* db.poll.findUniqueOrThrow({ where: { id: pollId } })).toMatchObject({
        closesAt: null,
        closedAt: null,
      });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
