import type { ConversationPhase } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { AlreadyExistsException } from "#effect/errors";
import { CONVERSATION_TITLE_MAX_LENGTH, circleChatClientMutators } from "#mutations/index";

interface SeedStatusOptions {
  readonly phase: ConversationPhase;
  readonly label: string;
  readonly state: "proposed" | "active" | "dismissed" | "removed";
  readonly position: number;
}

const seedStatus = Effect.fn("test.seedStatus")(function* (options: SeedStatusOptions) {
  const db = yield* PrismaService;

  return yield* db.circleStatus.create({ data: { teamId: ALL_HANDS_TEAM_ID, ...options } });
});

interface CreateStatusOptions {
  readonly teamId?: string;
  readonly phase: string;
  readonly label: string;
}

const createStatus = ({ teamId = ALL_HANDS_TEAM_ID, phase, label }: CreateStatusOptions) => {
  const id = createId();

  return runMutator(circleChatClientMutators.createStatus, {
    args: { teamId, id, phase: phase as ConversationPhase, label },
    ctx: BRUNO_CTX,
  }).pipe(
    Effect.exit,
    Effect.map((exit) => ({ id, exit })),
  );
};

const findStatus = Effect.fn("test.findStatus")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.circleStatus.findUnique({ where: { id } });
});

const connectAllHandsAsDisconnectedPeer = Effect.gen(function* () {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role: "peer",
      status: "disconnected",
      teamId: ALL_HANDS_TEAM_ID,
      displayName: "Acme",
    },
  });
});

const taken = Exit.fail(
  new AlreadyExistsException({
    message: "This circle already has a status with that name",
    entityName: "circleStatus",
  }),
);

describe("[zero.client] circleChat.createStatus", () => {
  it.effect(
    "adds an active status with its icon after every status the circle already has",
    Effect.fn(
      function* () {
        yield* seedStatus({ phase: "doing", label: "In review", state: "active", position: 3 });
        yield* seedStatus({ phase: "waiting", label: "Blocked", state: "proposed", position: 7 });

        const id = createId();

        yield* runMutator(circleChatClientMutators.createStatus, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            id,
            phase: "doing",
            label: "  Ready to ship ",
            icon: "rocket",
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* findStatus(id)).toMatchObject({
          teamId: ALL_HANDS_TEAM_ID,
          phase: "doing",
          label: "Ready to ship",
          icon: "rocket",
          state: "active",
          examplePostIds: [],
          position: 8,
          reviewedByMemberId: BRUNO_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps a long label whole",
    Effect.fn(
      function* () {
        const label = "Waiting on legal review from Northwind's procurement team";
        const long = yield* createStatus({ phase: "waiting", label });

        expect(Exit.isSuccess(long.exit)).toBe(true);
        expect(yield* findStatus(long.id)).toMatchObject({ phase: "waiting", label });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a label past the technical bound or a phase outside the loop",
    Effect.fn(
      function* () {
        const tooLong = yield* createStatus({
          phase: "doing",
          label: "x".repeat(CONVERSATION_TITLE_MAX_LENGTH + 1),
        });
        const offLoop = yield* createStatus({ phase: "archived", label: "Archived" });

        expect(Exit.isFailure(tooLong.exit)).toBe(true);
        expect(Exit.isFailure(offLoop.exit)).toBe(true);
        expect(yield* findStatus(tooLong.id)).toBeNull();
        expect(yield* findStatus(offLoop.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a label another active status uses in any phase, ignoring case",
    Effect.fn(
      function* () {
        yield* seedStatus({ phase: "doing", label: "In review", state: "active", position: 1 });

        const duplicate = yield* createStatus({ phase: "waiting", label: " in REVIEW " });

        expect(duplicate.exit).toStrictEqual(taken);
        expect(yield* findStatus(duplicate.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "reuses a label that only a removed or dismissed status had",
    Effect.fn(
      function* () {
        yield* seedStatus({ phase: "done", label: "Shipped", state: "removed", position: 1 });
        yield* seedStatus({ phase: "doing", label: "In QA", state: "dismissed", position: 2 });

        const shipped = yield* createStatus({ phase: "done", label: "Shipped" });
        const qa = yield* createStatus({ phase: "doing", label: "In QA" });

        expect(Exit.isSuccess(shipped.exit)).toBe(true);
        expect(Exit.isSuccess(qa.exit)).toBe(true);
        expect(yield* findStatus(qa.id)).toMatchObject({ state: "active", position: 4 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a circle the caller isn't in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const elsewhere = yield* db.team.create({
          data: {
            name: "Elsewhere",
            slug: "elsewhere",
            emoji: "🛰️",
            orgId: REINTERSECT_ORG_ID,
            head: { create: { createdAt: new Date() } },
          },
        });

        const outsider = yield* createStatus({
          teamId: elsewhere.id,
          phase: "doing",
          label: "In review",
        });

        expect(outsider.exit).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* findStatus(outsider.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a read-only circle",
    Effect.fn(
      function* () {
        yield* connectAllHandsAsDisconnectedPeer;

        const readOnly = yield* createStatus({ phase: "doing", label: "In review" });

        expect(readOnly.exit).toStrictEqual(Exit.fail(new ConnectCircleReadOnlyError()));
        expect(yield* findStatus(readOnly.id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
