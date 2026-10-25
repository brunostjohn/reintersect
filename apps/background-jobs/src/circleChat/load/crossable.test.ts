import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { ALL_HANDS_TEAM_ID, createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Order } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { loadCardMessageRows, loadStreamRows } from "#circleChat/load/rows";

const testLayer = createAllDbsLayer({ seed: true });

const CONNECTED_AT = new Date("2026-10-01T12:00:00.000Z");

const POST_ID = "crossable-conversation";

interface MessageOptions {
  readonly id: string;
  readonly createdAt: Date;
  readonly internal?: boolean;
  readonly authorId?: string;
  readonly uploadStaged?: boolean;
}

const message = ({
  id,
  createdAt,
  internal = false,
  authorId = BRUNO_MEMBER_ID,
  uploadStaged = false,
}: MessageOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamMessageBoardPostComment.create({
      data: {
        id,
        postId: POST_ID,
        teamId: ALL_HANDS_TEAM_ID,
        content: textDocument(id),
        authorId,
        internal,
        filing: "explicit",
        createdAt,
        uploadStaged,
      },
    });
    yield* db.circleStreamEntry
      .create({
        data: {
          id: createId(),
          teamId: ALL_HANDS_TEAM_ID,
          kind: "message",
          messageId: id,
          createdAt,
        },
      })
      .pipe(Effect.unless(() => uploadStaged));
  });

const connectToPartner = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: ALL_HANDS_TEAM_ID,
            displayName: "All hands",
          },
          {
            kind: "reintersect",
            role: "peer",
            status: "active",
            joinedAt: CONNECTED_AT,
            displayName: "Partner",
          },
        ],
      },
    },
  });
});

const seedMessages = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* ensureAgentActor;
  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument("Launch"),
      content: textDocument("Launch"),
    },
  });
  yield* message({ id: "said-before", createdAt: new Date("2026-09-30T12:00:00.000Z") });
  yield* message({ id: "said", createdAt: new Date("2026-10-02T12:00:00.000Z") });
  yield* message({
    id: "between-us",
    createdAt: new Date("2026-10-02T12:01:00.000Z"),
    internal: true,
  });
  yield* message({
    id: "agent-said",
    createdAt: new Date("2026-10-02T12:02:00.000Z"),
    authorId: CIRCLE_AGENT_ACTOR_ID,
  });
});

const idsOf = (rows: ReadonlyArray<{ readonly id: string }>) =>
  Array.sort(
    Array.map(rows, ({ id }) => id),
    Order.string,
  );

describe("structuring inputs in a circle shared with another workspace", () => {
  it.effect("feed a crossing card only from messages that crossed the connection", () =>
    Effect.gen(function* () {
      yield* seedMessages;
      yield* connectToPartner;

      const cardRows = yield* loadCardMessageRows(POST_ID, 40);
      const streamRows = yield* loadStreamRows({
        teamId: ALL_HANDS_TEAM_ID,
        through: new Date("2026-10-03T00:00:00.000Z"),
      });

      expect(idsOf(cardRows)).toEqual(["said"]);
      expect(idsOf(streamRows)).toContain("said");
      expect(
        Array.intersection(idsOf(streamRows), ["between-us", "agent-said", "said-before"]),
      ).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leave a reply out of the card while its uploads are staged, shared or not", () =>
    Effect.gen(function* () {
      yield* seedMessages;
      yield* message({
        id: "staged-reply",
        createdAt: new Date("2026-10-02T12:03:00.000Z"),
        uploadStaged: true,
      });

      const unshared = idsOf(yield* loadCardMessageRows(POST_ID, 40));

      yield* connectToPartner;

      const shared = idsOf(yield* loadCardMessageRows(POST_ID, 40));

      expect(unshared).toEqual(["agent-said", "between-us", "said", "said-before"]);
      expect(shared).toEqual(["said"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("read every message while the circle has no partner workspace", () =>
    Effect.gen(function* () {
      yield* seedMessages;

      expect(idsOf(yield* loadCardMessageRows(POST_ID, 40))).toEqual([
        "agent-said",
        "between-us",
        "said",
        "said-before",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
