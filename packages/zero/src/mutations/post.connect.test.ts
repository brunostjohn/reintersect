import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { ConnectCircleReadOnlyError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, validParagraphContent } from "#__test__/index";
import { postClientMutators } from "#mutations/index";

type PeerRole = "host" | "peer";
type PeerStatus = "active" | "paused" | "disconnected" | "revoked";

interface ConnectTeamOptions {
  teamId: string;
  role: PeerRole;
  status: PeerStatus;
}

const connectTeam = Effect.fn("test.connectTeam")(function* ({
  teamId,
  role,
  status,
}: ConnectTeamOptions) {
  const db = yield* PrismaService;

  const connection = yield* db.teamConnection.create({
    data: { status: "active", secret: { create: { linkNonce: createId() } } },
  });

  yield* db.teamConnectionPeer.create({
    data: {
      connectionId: connection.id,
      kind: "reintersect",
      role,
      status,
      teamId,
      displayName: "Acme",
    },
  });
});

const seedPost = Effect.fn("test.seedPost")(function* (teamId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.create({
    data: {
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: validParagraphContent,
      content: validParagraphContent,
    },
  });

  return post.id;
});

const postExists = Effect.fn("test.postExists")(function* (postId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({ where: { id: postId } });

  return post !== null;
});

const createPost = (teamSlug: string) => {
  const now = Date.now();

  return runMutator(postClientMutators.create, {
    args: {
      id: createId(),
      title: validParagraphContent,
      content: validParagraphContent,
      teamSlug,
      createdAt: now,
      eventId: createUlid(now),
    },
    ctx: BRUNO_CTX,
  }).pipe(Effect.exit);
};

const readOnly = Exit.fail(new ConnectCircleReadOnlyError());

describe("[zero.client] post writes in connected circles", () => {
  it.effect.each(["disconnected", "revoked"] as const)(
    "refuses create, edit and delete in a %s peer circle",
    (status) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = yield* seedPost(ALL_HANDS_TEAM_ID);

        yield* connectTeam({ teamId: ALL_HANDS_TEAM_ID, role: "peer", status });

        const created = yield* createPost("all-hands");
        const edited = yield* runMutator(postClientMutators.edit, {
          args: { id: postId, title: validParagraphContent, content: { type: "doc" } },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const deleted = yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const stored = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });

        expect(created).toStrictEqual(readOnly);
        expect(edited).toStrictEqual(readOnly);
        expect(deleted).toStrictEqual(readOnly);
        expect(stored.editedAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect.each([
    { role: "peer", status: "active" },
    { role: "peer", status: "paused" },
    { role: "host", status: "revoked" },
  ] as const)("keeps a $role circle writable while its peer row is $status", ({ role, status }) =>
    Effect.gen(function* () {
      const postId = yield* seedPost(ALL_HANDS_TEAM_ID);

      yield* connectTeam({ teamId: ALL_HANDS_TEAM_ID, role, status });

      const created = yield* createPost("all-hands");
      const deleted = yield* runMutator(postClientMutators.delete, {
        args: { postId, teamSlug: "all-hands" },
        ctx: BRUNO_CTX,
      }).pipe(Effect.exit);

      expect(created).toStrictEqual(Exit.succeed(undefined));
      expect(deleted).toStrictEqual(Exit.succeed(undefined));
      expect(yield* postExists(postId)).toBe(false);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("leaves circles without a connection writable", () =>
    Effect.gen(function* () {
      yield* connectTeam({ teamId: ALL_HANDS_TEAM_ID, role: "peer", status: "disconnected" });

      const postId = yield* seedPost(FRENS_TEAM_ID);

      const created = yield* createPost("frens");
      const edited = yield* runMutator(postClientMutators.edit, {
        args: { id: postId, title: validParagraphContent, content: validParagraphContent },
        ctx: BRUNO_CTX,
      }).pipe(Effect.exit);

      expect(created).toStrictEqual(Exit.succeed(undefined));
      expect(edited).toStrictEqual(Exit.succeed(undefined));
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
