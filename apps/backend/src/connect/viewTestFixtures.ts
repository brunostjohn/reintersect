import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { buildSortPath, createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { plainTitleDocument } from "@reintersect/tiptap/server";
import { seedDecision } from "@reintersect/zero/test";
import { Effect } from "effect";
import { createHostConnection } from "./peers";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  readOnlyKey,
  seedHostCircle,
  seedReintersectPeer,
  seedSlackPeer,
} from "./testFixtures";

const BASE = Date.parse("2026-09-01T12:00:00.000Z");

export const minutesAfterBase = (minutes: number) => new Date(BASE + minutes * 60_000);

export const paragraphDocument = (text: string) => ({
  type: "doc" as const,
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const seedHostConnection = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
  const { connection } = yield* createHostConnection({
    paid: BRUNO_PAID,
    teamId,
    backfill: "none",
  });

  return {
    teamId,
    connectionId: connection.id,
    key: readOnlyKey(connection),
    linkNonce: connection.secret.linkNonce,
  };
});

export const seedReintersectOnlyConnection = Effect.gen(function* () {
  const link = yield* seedHostConnection;

  yield* seedReintersectPeer(link.connectionId);

  return link;
});

export const seedConnection = Effect.gen(function* () {
  const db = yield* PrismaService;

  const link = yield* seedHostConnection;
  const slackPeerId = yield* seedSlackPeer({ connectionId: link.connectionId });

  const external = yield* db.actor.create({
    data: {
      id: createId(),
      kind: "external",
      displayName: "Aaron",
      avatarUrl: "https://avatars.slack-edge.com/aaron.png",
      sourcePeerId: slackPeerId,
      externalUserId: "U_AARON",
      externalWorkspaceName: "Rocicorp",
    },
  });

  return { ...link, slackPeerId, externalActorId: external.id };
});

export const seedAgentActor = Effect.flatMap(PrismaService, (db) =>
  db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  }),
);

export interface SeedPostOptions {
  readonly id?: string;
  readonly teamId: string;
  readonly authorId: string;
  readonly title: string;
  readonly createdAt: Date;
  readonly content?: object;
}

export const seedPost = ({ id, teamId, authorId, title, createdAt, content }: SeedPostOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPost.create({
      data: {
        id,
        teamId,
        authorId,
        createdAt,
        title: plainTitleDocument(title),
        content: content ?? paragraphDocument(title),
      },
    }),
  );

export interface SeedReplyOptions {
  readonly postId: string;
  readonly authorId: string;
  readonly createdAt: Date;
  readonly text: string;
  readonly internal?: boolean;
  readonly parent?: { readonly id: string; readonly sortPath: string };
  readonly content?: object;
}

export const seedReply = ({
  postId,
  authorId,
  createdAt,
  text,
  internal = false,
  parent,
  content,
}: SeedReplyOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const eventId = createUlid(createdAt.getTime());
    const sortPath = buildSortPath(parent?.sortPath ?? null, eventId);

    const reply = yield* db.teamMessageBoardPostComment.create({
      data: {
        postId,
        authorId,
        createdAt,
        internal,
        repliesToId: parent?.id ?? null,
        content: content ?? paragraphDocument(text),
      },
    });

    yield* db.teamMessageBoardPostEvent.create({
      data: {
        id: eventId,
        kind: "reply",
        rootPostId: postId,
        parentId: parent?.sortPath ?? null,
        sortPath,
        replyId: reply.id,
      },
    });

    return { id: reply.id, sortPath };
  });

export interface SeedThreadEventOptions {
  readonly postId: string;
  readonly kind: "postResolved" | "postDecisionUpdated" | "postMentioned" | "agentExecutionStarted";
  readonly createdAt: Date;
  readonly actorMemberId?: string;
  readonly decisionId?: string;
  readonly sourcePostId?: string;
  readonly sourceCommentId?: string;
}

export const seedThreadEvent = ({ postId, createdAt, ...event }: SeedThreadEventOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const id = createUlid(createdAt.getTime());

    yield* db.teamMessageBoardPostEvent.create({
      data: { id, rootPostId: postId, sortPath: id, ...event },
    });

    return { id, sortPath: id };
  });

export const seedCrossableDecision = (options: Parameters<typeof seedDecision>[0]) =>
  Effect.tap(seedDecision(options), (id) =>
    Effect.flatMap(PrismaService, (db) =>
      db.teamMessageBoardPostDecision.update({ where: { id }, data: { crossable: true } }),
    ),
  );
