import type { Prisma } from "@reintersect/database";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, Option, Order, pipe } from "effect";
import { formatActorName, formatDisplayName } from "#ai/tools/lib";

export interface WriteBackItem {
  readonly kind: "decision" | "thread";
  readonly postId: string;
  readonly title: string;
  readonly url: string;
  readonly owner: string | null;
}

const WRITE_BACK_MAX_ITEMS = 6;

const CONTEXT_USER_SELECT = {
  name: true,
  firstName: true,
  lastName: true,
} satisfies Prisma.UserSelect;

const CONTEXT_POST_SELECT = {
  id: true,
  aiGeneratedTitle: true,
  title: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  team: { select: { slug: true } },
  currentDecision: {
    select: {
      titleText: true,
      resolvedBy: { select: { user: { select: CONTEXT_USER_SELECT } } },
    },
  },
} satisfies Prisma.TeamMessageBoardPostSelect;

type ContextPost = Prisma.TeamMessageBoardPostGetPayload<{ select: typeof CONTEXT_POST_SELECT }>;

const decisionsFirstByTitle = Order.combine(
  Order.mapInput(Order.number, ({ kind }: WriteBackItem) => (kind === "decision" ? 0 : 1)),
  Order.mapInput(Order.string, ({ title }: WriteBackItem) => title),
);

const provenancePostIds = Effect.fn("memory.writeBack.provenance")(function* (
  memoryIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.agentMemoryProvenance.findMany({
    where: {
      memoryId: { in: [...memoryIds] },
      OR: [{ postId: { not: null } }, { decisionId: { not: null } }],
    },
    select: { postId: true, decision: { select: { postId: true } } },
  });

  return pipe(
    rows,
    Array.filterMap(({ decision, postId }) => Option.fromNullable(postId ?? decision?.postId)),
    Array.dedupe,
  );
});

const writeBackItem = Effect.fn("memory.writeBack.item")(function* (post: ContextPost) {
  const url = getConversationPermalink({
    origin: appUrl,
    postId: post.id,
    teamSlug: post.team.slug,
  });

  if (post.currentDecision) {
    const { resolvedBy, titleText } = post.currentDecision;

    return {
      kind: "decision",
      postId: post.id,
      title: titleText,
      url,
      owner: resolvedBy ? formatDisplayName(resolvedBy.user) : null,
    } satisfies WriteBackItem;
  }

  const title = post.aiGeneratedTitle ?? (yield* convertToMarkdown("title", post.title));

  return {
    kind: "thread",
    postId: post.id,
    title,
    url,
    owner: formatActorName(post.author),
  } satisfies WriteBackItem;
});

export interface WriteBackContextOptions {
  readonly externalRef: string;
  readonly linkedTeamIds: ReadonlyArray<string>;
  readonly memoryIds: ReadonlyArray<string>;
  readonly organizationId: string;
}

export const writeBackContext = Effect.fn("memory.writeBack.context")(function* ({
  externalRef,
  linkedTeamIds,
  memoryIds,
  organizationId,
}: WriteBackContextOptions) {
  const db = yield* PrismaService;

  const bound = yield* db.postResource.findMany({
    where: { organizationId, externalRef, boundBy: { not: "dismissed" }, dismissedAt: null },
    select: { postId: true },
  });
  const boundPostIds = Array.dedupe(bound.map(({ postId }) => postId));
  const fromProvenance = boundPostIds.length === 0 && memoryIds.length > 0;
  const postIds = fromProvenance ? yield* provenancePostIds(memoryIds) : boundPostIds;

  if (postIds.length === 0) return Array.empty<WriteBackItem>();

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: {
      id: { in: postIds },
      team: { orgId: organizationId },
      teamId: { in: [...linkedTeamIds] },
    },
    select: CONTEXT_POST_SELECT,
  });
  const items = yield* Effect.forEach(posts, writeBackItem);

  return pipe(items, Array.sort(decisionsFirstByTitle), Array.take(WRITE_BACK_MAX_ITEMS));
});
