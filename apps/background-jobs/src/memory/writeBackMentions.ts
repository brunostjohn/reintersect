import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { getChatMessagePermalink, getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, Option } from "effect";

export interface WriteBackMention {
  readonly postId: string | null;
  readonly title: string;
  readonly url: string;
}

const WRITE_BACK_MAX_MENTIONS = 10;

const MENTION_POST_SELECT = {
  id: true,
  aiGeneratedTitle: true,
  title: true,
  team: { select: { slug: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

type MentionPost = Prisma.TeamMessageBoardPostGetPayload<{ select: typeof MENTION_POST_SELECT }>;

const CHAT_MENTION_SELECT = {
  replyId: true,
  teamId: true,
  team: { select: { name: true, slug: true } },
} satisfies Prisma.ReferenceOccurrenceSelect;

type ChatMention = Prisma.ReferenceOccurrenceGetPayload<{ select: typeof CHAT_MENTION_SELECT }>;

const writeBackMention = Effect.fn("memory.writeBack.mention")(function* (post: MentionPost) {
  const title = post.aiGeneratedTitle ?? (yield* convertToMarkdown("title", post.title));

  return {
    postId: post.id,
    title,
    url: getConversationPermalink({ origin: appUrl, postId: post.id, teamSlug: post.team.slug }),
  } satisfies WriteBackMention;
});

const chatMention = ({ replyId, team }: ChatMention) =>
  Option.all({ messageId: Option.fromNullable(replyId), circle: Option.fromNullable(team) }).pipe(
    Option.map(
      ({ circle, messageId }): WriteBackMention => ({
        postId: null,
        title: `${circle.name} chat`,
        url: getChatMessagePermalink({ origin: appUrl, teamSlug: circle.slug, messageId }),
      }),
    ),
  );

export interface WriteBackMentionsOptions {
  readonly externalRef: string;
  readonly linkedTeamIds: ReadonlyArray<string>;
  readonly organizationId: string;
}

export const writeBackMentions = Effect.fn("memory.writeBack.mentions")(function* ({
  externalRef,
  linkedTeamIds,
  organizationId,
}: WriteBackMentionsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.postResource.findMany({
    where: {
      organizationId,
      externalRef,
      boundBy: "post",
      dismissedAt: null,
      post: { teamId: { in: [...linkedTeamIds] }, team: { orgId: organizationId } },
    },
    select: { post: { select: MENTION_POST_SELECT } },
    orderBy: { createdAt: "asc" },
    take: WRITE_BACK_MAX_MENTIONS,
  });
  const chats = yield* db.referenceOccurrence.findMany({
    where: {
      organizationId,
      externalRef,
      sourceKind: "reply",
      postId: null,
      teamId: { in: [...linkedTeamIds] },
      team: { is: { orgId: organizationId } },
    },
    select: CHAT_MENTION_SELECT,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const conversations = yield* Effect.forEach(rows, ({ post }) => writeBackMention(post));

  const firstPerCircle = Array.dedupeWith(chats, (left, right) => left.teamId === right.teamId);

  return Array.take(
    [...conversations, ...Array.filterMap(firstPerCircle, chatMention)],
    WRITE_BACK_MAX_MENTIONS,
  );
});
