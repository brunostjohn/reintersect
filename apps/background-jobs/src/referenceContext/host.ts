import type { Prisma } from "@reintersect/database";
import type { ReferenceContextHostRow } from "#referenceContext/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { REFERENCE_CONTEXT_POST_HOST_KEY } from "#exports/memorySync";

const HOST_AUTHOR_SELECT = {
  member: { select: { id: true, userId: true } },
} satisfies Prisma.ActorSelect;

const HOST_TEAM_SELECT = { id: true, name: true, orgId: true } satisfies Prisma.TeamSelect;

type HostAuthor = Prisma.ActorGetPayload<{ select: typeof HOST_AUTHOR_SELECT }>;

const memberOf = (author: HostAuthor) =>
  Option.map(Option.fromNullable(author.member), ({ id, userId }) => ({
    authorMemberId: id,
    authorUserId: userId,
  }));

const postHost = Effect.fn("referenceContext.host.post")(function* (postId: string) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost
    .findUnique({
      where: { id: postId },
      select: { author: { select: HOST_AUTHOR_SELECT }, team: { select: HOST_TEAM_SELECT } },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.flatMap(post, ({ author, team }) =>
    Option.map(
      memberOf(author),
      (member): ReferenceContextHostRow => ({
        ...member,
        kind: "post",
        commentId: null,
        postId,
        team,
      }),
    ),
  );
});

const messageHost = Effect.fn("referenceContext.host.message")(function* (commentId: string) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment
    .findUnique({
      where: { id: commentId },
      select: {
        postId: true,
        author: { select: HOST_AUTHOR_SELECT },
        team: { select: HOST_TEAM_SELECT },
        post: { select: { team: { select: HOST_TEAM_SELECT } } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.flatMap(comment, ({ author, post, postId, team }) =>
    Option.flatMap(memberOf(author), (member) =>
      Option.match(Option.fromNullable(postId), {
        onSome: (filedPostId) =>
          Option.map(
            Option.fromNullable(post?.team),
            (postTeam): ReferenceContextHostRow => ({
              ...member,
              kind: "reply",
              commentId,
              postId: filedPostId,
              team: postTeam,
            }),
          ),
        onNone: () =>
          Option.map(
            Option.fromNullable(team),
            (chatTeam): ReferenceContextHostRow => ({
              ...member,
              kind: "chat",
              commentId,
              postId: null,
              team: chatTeam,
            }),
          ),
      }),
    ),
  );
});

export interface LoadReferenceContextHostOptions {
  readonly commentId: string | null;
  readonly postId: string | null;
}

export const loadReferenceContextHost = ({ commentId, postId }: LoadReferenceContextHostOptions) =>
  Option.match(Option.fromNullable(commentId), {
    onSome: messageHost,
    onNone: () =>
      Option.match(Option.fromNullable(postId), {
        onSome: postHost,
        onNone: () => Effect.succeedNone,
      }),
  });

export const referenceContextWhere = (host: ReferenceContextHostRow, externalRef: string) =>
  host.kind === "post"
    ? ({
        postId_hostKey_externalRef: {
          postId: host.postId,
          hostKey: REFERENCE_CONTEXT_POST_HOST_KEY,
          externalRef,
        },
      } satisfies Prisma.ReferenceContextWhereUniqueInput)
    : ({
        commentId_externalRef: { commentId: host.commentId, externalRef },
      } satisfies Prisma.ReferenceContextWhereUniqueInput);

export const referenceContextCapWhere = (host: ReferenceContextHostRow) =>
  host.kind === "chat" ? { commentId: host.commentId } : { postId: host.postId };
