import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { loadReferencedPostIds } from "#memory/postLinkReferences";

const POST_LINK_SOURCE_SELECT = {
  id: true,
  authorId: true,
  content: true,
  teamId: true,
  title: true,
  comments: { where: PUBLISHED_COMMENT, select: { authorId: true, content: true } },
  team: { select: { orgId: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export type PostLinkSourcePost = Prisma.TeamMessageBoardPostGetPayload<{
  select: typeof POST_LINK_SOURCE_SELECT;
}>;

export const loadPostLinkSource = Effect.fn("memory.postLinks.load")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPost
    .findUnique({ where: { id: postId }, select: POST_LINK_SOURCE_SELECT })
    .pipe(Effect.map(Option.fromNullable));
});

export const bindPostLinks = Effect.fn("memory.postLinks.bind")(function* (
  post: PostLinkSourcePost,
) {
  const db = yield* PrismaService;

  const { inPost, inReplies } = yield* loadReferencedPostIds({
    inPost: [post.title, post.content],
    inReplies: post.comments.map(({ content }) => content),
  });
  const candidates = pipe(
    Array.appendAll(inPost, inReplies),
    Array.dedupe,
    Array.filter((id) => id !== post.id),
  );

  if (Array.isEmptyReadonlyArray(candidates)) {
    yield* db.postLink.deleteMany({ where: { fromPostId: post.id, kind: "mention" } });

    return;
  }

  const writerIds = Array.dedupe([post.authorId, ...post.comments.map(({ authorId }) => authorId)]);
  const targets = yield* db.teamMessageBoardPost.findMany({
    where: {
      id: { in: candidates },
      team: {
        orgId: post.team.orgId,
        OR: [
          { id: post.teamId },
          {
            teamMembers: {
              some: {
                memberId: { in: writerIds },
                disabled: false,
                member: {
                  deactivated: false,
                  teamMember: { some: { teamId: post.teamId, disabled: false } },
                },
              },
            },
          },
        ],
      },
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  const sourcedInPost = HashSet.fromIterable(inPost);

  yield* Effect.forEach(
    targets,
    ({ id }) => {
      const source = HashSet.has(sourcedInPost, id) ? "post" : "reply";

      return db.postLink.upsert({
        where: {
          fromPostId_toPostId_kind: { fromPostId: post.id, toPostId: id, kind: "mention" },
        },
        create: {
          organizationId: post.team.orgId,
          fromPostId: post.id,
          toPostId: id,
          kind: "mention",
          source,
        },
        update: { source },
      });
    },
    { discard: true },
  );

  yield* db.postLink.deleteMany({
    where: {
      fromPostId: post.id,
      kind: "mention",
      toPostId: { notIn: targets.map(({ id }) => id) },
    },
  });
});
