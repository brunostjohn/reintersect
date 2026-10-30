import type { JSONContent } from "@tiptap/core";
import type { StoryAuthorRow } from "#stories/units/authors";
import type { StoryMemoRow } from "#stories/voice/memoSpeakers";
import type { EvidenceLoadOptions, EvidenceSource, MessageCandidate } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, HashMap, Option, String } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import {
  authorNameOf,
  isStoryPersonAuthor,
  STORY_AUTHOR_SELECT,
  STORY_PERSON_AUTHOR,
} from "#stories/units/authors";
import { memoEvidenceTexts } from "#stories/units/memos";
import { memoMessageSpeakers, STORY_MEMO_SELECT } from "#stories/voice/memoSpeakers";
import { commentProvenanceKind, isAfterSince, keysOf, provenanceGate, sourcesBy } from "./draft.ts";
import { contentExcerpt } from "./excerpt.ts";

export const MESSAGE_CANDIDATES_PER_SOURCE = 60;

const MESSAGE_SELECT = {
  id: true,
  content: true,
  createdAt: true,
  author: { select: STORY_AUTHOR_SELECT },
  streamEntry: { select: { id: true } },
  voiceMemos: { select: STORY_MEMO_SELECT },
  _count: { select: { replies: true, inlineReplies: true, reactions: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

const changedSince = (since: EvidenceLoadOptions["since"]) =>
  Option.match(since, {
    onNone: () => ({}),
    onSome: (at) =>
      ({
        OR: [
          { createdAt: { gt: DateTime.toDate(at) } },
          {
            voiceMemos: {
              some: {
                status: "ready",
                speakers: {
                  some: { labeledAt: { gt: DateTime.toDate(at) }, segments: { some: {} } },
                },
              },
            },
          },
        ],
      }) satisfies Prisma.TeamMessageBoardPostCommentWhereInput,
  });

interface CandidateInput {
  readonly source: EvidenceSource;
  readonly postId: string;
  readonly teamId: string;
  readonly messageId: string;
  readonly provenanceKind: "post" | "reply" | "chat_message";
  readonly content: JSONContent | null;
  readonly voiceMemos: ReadonlyArray<StoryMemoRow>;
  readonly createdAt: Date;
  readonly author: StoryAuthorRow;
  readonly replyCount: number;
  readonly reactionCount: number;
}

const candidateOf = ({
  source,
  postId,
  teamId,
  messageId,
  provenanceKind,
  content,
  voiceMemos,
  createdAt,
  author,
  replyCount,
  reactionCount,
}: CandidateInput) =>
  Option.map(
    Option.liftPredicate(
      contentExcerpt({ content, memos: memoEvidenceTexts(voiceMemos) }),
      String.isNonEmpty,
    ),
    (excerpt): MessageCandidate => ({
      postId,
      messageId,
      replyCount,
      reactionCount,
      draft: {
        id: `message:${messageId}`,
        kind: "message",
        provenance: {
          kind: provenanceKind,
          ref: messageId,
          quote: null,
          ...provenanceGate(source.gate),
        },
        gate: source.gate,
        at: DateTime.unsafeFromDate(createdAt),
        authorMemberId: author.memberId,
        ...authorNameOf(author),
        sourceKey: source.sourceKey,
        excerpt,
        phase: null,
        speakers: memoMessageSpeakers({ content, memos: voiceMemos }),
        ...(provenanceKind === "post" ? {} : { run: { kind: "circle" as const, teamId } }),
      },
    }),
  );

export const loadMessageCandidates = Effect.fn("stories.write.evidence.messages")(function* ({
  organizationId,
  sources,
  since,
}: EvidenceLoadOptions) {
  const db = yield* PrismaService;

  const byPost = sourcesBy(
    Array.filter(sources, ({ kind }) => kind === "conversation"),
    ({ postId }) => postId,
  );
  const postIds = keysOf(byPost);

  if (!Array.isNonEmptyReadonlyArray(postIds)) return Array.empty<MessageCandidate>();

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: postIds }, team: { orgId: organizationId } },
    select: {
      id: true,
      teamId: true,
      content: true,
      createdAt: true,
      fromChat: true,
      author: { select: STORY_AUTHOR_SELECT },
      _count: { select: { reactions: true } },
      comments: {
        where: {
          ...PUBLISHED_COMMENT,
          internal: false,
          author: STORY_PERSON_AUTHOR,
          ...changedSince(since),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: MESSAGE_CANDIDATES_PER_SOURCE,
        select: MESSAGE_SELECT,
      },
    },
  });

  return Array.flatMap(posts, (post) =>
    Option.match(HashMap.get(byPost, post.id), {
      onNone: () => Array.empty<MessageCandidate>(),
      onSome: (source) => {
        const opener = Option.liftPredicate(
          post,
          ({ fromChat, author, createdAt }) =>
            !fromChat && isStoryPersonAuthor(author) && isAfterSince(since, createdAt),
        );

        return Array.getSomes([
          Option.flatMap(opener, ({ id, content, createdAt, author, _count }) =>
            candidateOf({
              source,
              postId: id,
              teamId: post.teamId,
              messageId: id,
              provenanceKind: "post",
              content,
              voiceMemos: [],
              createdAt,
              author,
              replyCount: 0,
              reactionCount: _count.reactions,
            }),
          ),
          ...Array.map(post.comments, (comment) =>
            candidateOf({
              source,
              postId: post.id,
              teamId: post.teamId,
              messageId: comment.id,
              provenanceKind: commentProvenanceKind(comment.streamEntry),
              content: comment.content,
              voiceMemos: comment.voiceMemos,
              createdAt: comment.createdAt,
              author: comment.author,
              replyCount: comment._count.replies + comment._count.inlineReplies,
              reactionCount: comment._count.reactions,
            }),
          ),
        ]);
      },
    }),
  );
});
