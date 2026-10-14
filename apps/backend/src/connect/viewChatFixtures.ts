import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Effect, Option } from "effect";
import { paragraphDocument, seedAgentActor } from "./viewTestFixtures";

export const EMPTY_DOCUMENT = { type: "doc" as const, content: [{ type: "paragraph" }] };

export interface SeedChatMessageOptions {
  readonly teamId: string;
  readonly authorId: string;
  readonly createdAt: Date;
  readonly text: string;
  readonly content?: object;
  readonly postId?: string;
  readonly internal?: boolean;
  readonly replyToMessageId?: string;
  readonly editedAt?: Date;
  readonly saidAt?: Date;
  readonly inStream?: boolean;
}

export const seedChatMessage = Effect.fn("test.seedChatMessage")(function* ({
  teamId,
  authorId,
  createdAt,
  text,
  content,
  postId,
  internal = false,
  replyToMessageId,
  editedAt,
  saidAt,
  inStream = true,
}: SeedChatMessageOptions) {
  const db = yield* PrismaService;

  const id = createId();
  const entryId = createUlid(createdAt.getTime());

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId,
      authorId,
      createdAt,
      internal,
      postId: postId ?? null,
      filing: postId === undefined ? "pending" : "machine",
      replyToMessageId: replyToMessageId ?? null,
      editedAt: editedAt ?? null,
      saidAt: saidAt ?? null,
      content: content ?? paragraphDocument(text),
    },
  });
  yield* Effect.when(
    db.circleStreamEntry.create({
      data: { id: entryId, teamId, kind: "message", messageId: id, createdAt },
    }),
    () => inStream,
  );
  yield* Effect.transposeMapOption(Option.fromNullable(postId), (rootPostId) =>
    db.teamMessageBoardPostEvent.create({
      data: { id: entryId, kind: "reply", rootPostId, sortPath: entryId, replyId: id },
    }),
  );

  return { id, entryId };
});

export interface SeedChatConversationOptions {
  readonly teamId: string;
  readonly title: string;
  readonly createdAt: Date;
  readonly authorId?: string;
}

export const seedChatConversation = Effect.fn("test.seedChatConversation")(function* ({
  teamId,
  title,
  createdAt,
  authorId = CIRCLE_AGENT_ACTOR_ID,
}: SeedChatConversationOptions) {
  const db = yield* PrismaService;

  yield* seedAgentActor;

  return yield* db.teamMessageBoardPost.create({
    data: {
      teamId,
      authorId,
      createdAt,
      fromChat: true,
      title: EMPTY_DOCUMENT,
      aiGeneratedTitle: title,
      content: EMPTY_DOCUMENT,
    },
  });
});

export interface SeedStreamAnchorOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly createdAt: Date;
}

export const seedStreamAnchor = ({ teamId, postId, createdAt }: SeedStreamAnchorOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.circleStreamEntry.create({
      data: {
        id: createUlid(createdAt.getTime()),
        teamId,
        kind: "conversation",
        postId,
        createdAt,
      },
    }),
  );

export interface SeedStreamCallOptions {
  readonly teamId: string;
  readonly callId: string;
  readonly createdAt: Date;
}

export const seedStreamCall = ({ teamId, callId, createdAt }: SeedStreamCallOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.circleStreamEntry.create({
      data: { id: createUlid(createdAt.getTime()), teamId, kind: "call", callId, createdAt },
    }),
  );

export const seedImportedActor = (displayName: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.actor.create({ data: { id: createId(), kind: "imported", displayName } }),
  );
