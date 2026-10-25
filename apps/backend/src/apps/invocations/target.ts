import type { ActorIdentityRow } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { AppMessageActionTargetSchema } from "./rpc";
import type { ActionContextAuthor, ActionTarget, InvocationActor, NamedMember } from "./types";
import { REINTERSECT_APP_EVENT_TITLE_MAX_LENGTH } from "@reintersect/api/apps";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { AppInvocationRejectedError } from "@reintersect/effect/services";
import { actorIdentity } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, pipe } from "effect";

export const ACTION_MESSAGE_TEXT_MAX_LENGTH = 4000;

const missing = () => new AppInvocationRejectedError({ reason: "missing" });

export const actionAuthor = (row: ActorIdentityRow): ActionContextAuthor => {
  const identity = actorIdentity(row);

  return {
    id: identity.id,
    kind: identity.kind,
    memberId: Option.getOrNull(identity.memberId),
    displayName: identity.name.slice(0, REINTERSECT_APP_EVENT_TITLE_MAX_LENGTH),
  };
};

export const memberAuthor = (member: NamedMember): ActionContextAuthor => ({
  id: member.id,
  kind: "member",
  memberId: member.id,
  displayName: member.user.name.slice(0, REINTERSECT_APP_EVENT_TITLE_MAX_LENGTH),
});

interface PlainTextOptions {
  readonly title: Option.Option<JSONContent>;
  readonly content: JSONContent;
  readonly maxLength: number;
}

export const plainMessageText = Effect.fn("appInvocations.plainText")(function* ({
  title,
  content,
  maxLength,
}: PlainTextOptions) {
  const heading = yield* Effect.transposeMapOption(title, (value) =>
    convertToPlainText("title", value),
  );
  const body = yield* convertToPlainText("comments", content);

  return pipe(
    [Option.getOrElse(heading, () => ""), body],
    Array.filter((part) => part.trim() !== ""),
    Array.join("\n\n"),
    (text) => text.slice(0, maxLength),
  );
});

const actionableCircle = ({ memberId, orgId }: InvocationActor) => ({
  orgId,
  external: false,
  teamMembers: { some: { memberId, disabled: false } },
});

const commentTarget = Effect.fn("appInvocations.commentTarget")(function* (
  actor: InvocationActor,
  commentId: string,
) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      id: commentId,
      uploadStaged: false,
      OR: [
        { post: { team: actionableCircle(actor) } },
        { postId: null, team: actionableCircle(actor) },
      ],
    },
    select: {
      id: true,
      content: true,
      createdAt: true,
      teamId: true,
      postId: true,
      author: { select: ACTOR_IDENTITY_SELECT },
      streamEntry: { select: { id: true } },
      post: { select: { teamId: true } },
    },
  });
  const found = yield* Option.fromNullable(comment).pipe(Effect.orElseFail(missing));

  const teamId = yield* Option.fromNullable(found.post?.teamId ?? found.teamId).pipe(
    Effect.orElseFail(missing),
  );

  return {
    host: found.streamEntry === null ? "reply" : "chat_message",
    message: {
      id: found.id,
      text: yield* plainMessageText({
        title: Option.none(),
        content: found.content,
        maxLength: ACTION_MESSAGE_TEXT_MAX_LENGTH,
      }),
      author: actionAuthor(found.author),
      createdAt: found.createdAt,
    },
    conversationId: found.postId,
    teamId,
    partnerMemberId: null,
    targetCommentId: found.id,
    targetMessageId: null,
    content: found.content,
  } satisfies ActionTarget;
});

const postTarget = Effect.fn("appInvocations.postTarget")(function* (
  actor: InvocationActor,
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findFirst({
    where: { id: postId, team: actionableCircle(actor) },
    select: {
      id: true,
      title: true,
      content: true,
      createdAt: true,
      teamId: true,
      author: { select: ACTOR_IDENTITY_SELECT },
    },
  });
  const found = yield* Option.fromNullable(post).pipe(Effect.orElseFail(missing));

  return {
    host: "conversation",
    message: {
      id: found.id,
      text: yield* plainMessageText({
        title: Option.some(found.title),
        content: found.content,
        maxLength: ACTION_MESSAGE_TEXT_MAX_LENGTH,
      }),
      author: actionAuthor(found.author),
      createdAt: found.createdAt,
    },
    conversationId: found.id,
    teamId: found.teamId,
    partnerMemberId: null,
    targetCommentId: null,
    targetMessageId: null,
    content: found.content,
  } satisfies ActionTarget;
});

const dmTarget = Effect.fn("appInvocations.dmTarget")(function* (
  actor: InvocationActor,
  messageId: string,
) {
  const db = yield* PrismaService;

  const message = yield* db.memberChatMessage.findFirst({
    where: {
      id: messageId,
      uploadStaged: false,
      OR: [{ fromMemberId: actor.memberId }, { toMemberId: actor.memberId }],
      fromMember: { organizationId: actor.orgId, deactivated: false },
      toMember: { organizationId: actor.orgId, deactivated: false },
    },
    select: {
      id: true,
      content: true,
      createdAt: true,
      fromMemberId: true,
      toMemberId: true,
      fromMember: { select: { id: true, user: { select: { name: true } } } },
    },
  });
  const found = yield* Option.fromNullable(message).pipe(Effect.orElseFail(missing));

  return {
    host: "dm_message",
    message: {
      id: found.id,
      text: yield* plainMessageText({
        title: Option.none(),
        content: found.content,
        maxLength: ACTION_MESSAGE_TEXT_MAX_LENGTH,
      }),
      author: memberAuthor(found.fromMember),
      createdAt: found.createdAt,
    },
    conversationId: null,
    teamId: null,
    partnerMemberId: found.fromMemberId === actor.memberId ? found.toMemberId : found.fromMemberId,
    targetCommentId: null,
    targetMessageId: found.id,
    content: found.content,
  } satisfies ActionTarget;
});

export const loadActionTarget = (
  actor: InvocationActor,
  target: typeof AppMessageActionTargetSchema.Type,
) =>
  Match.value(target).pipe(
    Match.discriminatorsExhaustive("kind")({
      comment: ({ id }) => commentTarget(actor, id),
      post: ({ id }) => postTarget(actor, id),
      message: ({ id }) => dmTarget(actor, id),
    }),
  );
