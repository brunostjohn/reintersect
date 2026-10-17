import type { ConversationType } from "@reintersect/database/browser";
import type { ReactNode } from "react";
import type { ReviewComment, ReviewCommentInput } from "@/lib/agents/review/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import {
  REVIEW_COMMENT_EXCERPT_LINE_MAX_LENGTH,
  REVIEW_COMMENT_EXCERPT_MAX_LINES,
  REVIEW_COMMENT_LIMIT,
} from "@reintersect/zero/mutations";
import { createContext, useContext, useMemo, useState } from "react";
import { captureMobileEvent } from "@/lib/analytics";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export interface ReviewReveal {
  readonly comment: ReviewComment;
  readonly nonce: number;
}

export interface ReviewComments {
  readonly items: ReadonlyArray<ReviewComment>;
  readonly revealRequest: ReviewReveal | undefined;
  readonly add: (input: ReviewCommentInput) => ReviewComment | undefined;
  readonly update: (id: string, body: string) => void;
  readonly remove: (id: string) => void;
  readonly take: () => ReadonlyArray<ReviewComment>;
  readonly settle: (comments: ReadonlyArray<ReviewComment>, sent: boolean) => void;
  readonly reveal: (id: string) => void;
  readonly consumeReveal: (nonce: number) => void;
}

interface ReviewCommentsProviderProps {
  readonly conversationId: string;
  readonly conversationType: ConversationType;
  readonly onReveal?: (comment: ReviewComment) => void;
  readonly children: ReactNode;
}

const NO_COMMENTS: ReadonlyArray<ReviewComment> = [];
const NO_IDS: ReadonlySet<string> = new Set();

const ReviewCommentsContext = createContext<ReviewComments | undefined>(undefined);

const boundedExcerpt = (excerpt: ReadonlyArray<string>) =>
  excerpt
    .slice(0, REVIEW_COMMENT_EXCERPT_MAX_LINES)
    .map((line) => line.slice(0, REVIEW_COMMENT_EXCERPT_LINE_MAX_LENGTH));

const failWith = (title: string) => (ok: boolean) => {
  if (!ok) showToast({ kind: "error", title });
};

export const ReviewCommentsProvider = ({
  conversationId,
  conversationType,
  onReveal,
  children,
}: ReviewCommentsProviderProps) => {
  const zero = useZero();
  const [rows] = useQuery(queries.reviewComments.forConversation({ conversationId }));
  const [taken, setTaken] = useState(NO_IDS);
  const [revealRequest, setRevealRequest] = useState<ReviewReveal>();
  const saved = useMemo(
    (): ReadonlyArray<ReviewComment> =>
      rows?.filter((comment) => comment.conversationId === conversationId) ?? NO_COMMENTS,
    [rows, conversationId],
  );
  const items = useMemo(
    () => (taken.size === 0 ? saved : saved.filter(({ id }) => !taken.has(id))),
    [saved, taken],
  );

  const removeIds = (ids: ReadonlyArray<string>) =>
    observeMutation(() =>
      zero.mutate(mutators.reviewComment.remove({ ids: [...ids] })),
    ).confirmed.then(failWith(m.agents_review_comment_remove_failed()));

  const restore = (comments: ReadonlyArray<ReviewComment>) => {
    const restored = new Set(comments.map(({ id }) => id));

    setTaken((current) => new Set([...current].filter((id) => !restored.has(id))));
  };

  const value: ReviewComments = {
    items,
    revealRequest,
    add: (input) => {
      const body = input.body.trim();

      if (body.length === 0) return undefined;
      if (saved.length >= REVIEW_COMMENT_LIMIT) {
        showToast({
          kind: "error",
          title: m.agents_review_comment_limit_reached({ limit: REVIEW_COMMENT_LIMIT }),
        });
        return undefined;
      }

      const comment = {
        ...input,
        excerpt: boundedExcerpt(input.excerpt),
        body,
        id: createId(),
        conversationId,
      } satisfies ReviewComment;

      void observeMutation(() =>
        zero.mutate(mutators.reviewComment.add({ ...comment, excerpt: [...comment.excerpt] })),
      ).confirmed.then(failWith(m.agents_review_comment_save_failed()));

      return comment;
    },
    update: (id, body) => {
      const next = body.trim();

      if (next.length === 0) return;
      void observeMutation(() =>
        zero.mutate(mutators.reviewComment.edit({ id, body: next })),
      ).confirmed.then(failWith(m.agents_review_comment_save_failed()));
    },
    remove: (id) => void removeIds([id]),
    take: () => {
      if (items.length === 0) return NO_COMMENTS;

      setTaken((current) => new Set([...current, ...items.map(({ id }) => id)]));

      return items;
    },
    settle: (comments, sent) => {
      if (comments.length === 0) return;
      if (!sent) {
        restore(comments);
        return;
      }

      void removeIds(comments.map(({ id }) => id)).finally(() => restore(comments));
      captureMobileEvent("agent_review_comments_sent", {
        conversation_id: conversationId,
        agent_kind: conversationType,
        comment_count: comments.length,
      });
    },
    reveal: (id) => {
      const comment = items.find((candidate) => candidate.id === id);

      if (comment === undefined) return;

      setRevealRequest((current) => ({ comment, nonce: (current?.nonce ?? 0) + 1 }));
      onReveal?.(comment);
    },
    consumeReveal: (nonce) =>
      setRevealRequest((current) => (current?.nonce === nonce ? undefined : current)),
  };

  return <ReviewCommentsContext.Provider value={value}>{children}</ReviewCommentsContext.Provider>;
};

export const useReviewComments = () => useContext(ReviewCommentsContext);

export const hasReviewComments = (review: ReviewComments | undefined) =>
  review !== undefined && review.items.length > 0;
