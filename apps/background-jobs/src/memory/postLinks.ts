import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { extractReintersectLinks, reintersectLinkPostId } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { getLinkHrefs, getMentionedPostIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, HashSet, Option, pipe } from "effect";

const POST_LINK_SOURCE_SELECT = {
  id: true,
  authorId: true,
  content: true,
  teamId: true,
  title: true,
  comments: { select: { content: true } },
  team: { select: { orgId: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export type PostLinkSourcePost = Prisma.TeamMessageBoardPostGetPayload<{
  select: typeof POST_LINK_SOURCE_SELECT;
}>;

const linkedPostIds = (hrefs: ReadonlyArray<string>) =>
  pipe(
    extractReintersectLinks({ origin: appUrl, texts: hrefs }),
    Array.filterMap(reintersectLinkPostId),
  );

const referencedPostIds = (...contents: ReadonlyArray<JSONContent | null | undefined>) =>
  Array.dedupe([...linkedPostIds(getLinkHrefs(...contents)), ...getMentionedPostIds(...contents)]);

export interface AccessibleTeamOptions {
  readonly authorId: string;
  readonly organizationId: string;
}

export const accessibleTeamWhere = ({
  authorId,
  organizationId,
}: AccessibleTeamOptions): Prisma.TeamWhereInput => ({
  orgId: organizationId,
  teamMembers: { some: { memberId: authorId, disabled: false, member: { deactivated: false } } },
});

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

  const inPost = referencedPostIds(post.title, post.content);
  const inReplies = referencedPostIds(...post.comments.map(({ content }) => content));
  const candidates = pipe(
    Array.appendAll(inPost, inReplies),
    Array.dedupe,
    Array.filter((id) => id !== post.id),
  );

  if (Array.isEmptyReadonlyArray(candidates)) {
    yield* db.postLink.deleteMany({ where: { fromPostId: post.id, kind: "mention" } });

    return;
  }

  const targets = yield* db.teamMessageBoardPost.findMany({
    where: {
      id: { in: candidates },
      team: accessibleTeamWhere({ authorId: post.authorId, organizationId: post.team.orgId }),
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
