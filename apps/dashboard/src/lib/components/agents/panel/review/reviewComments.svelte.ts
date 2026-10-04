import type { ReviewComment } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import {
  REVIEW_COMMENT_EXCERPT_LINE_MAX_LENGTH,
  REVIEW_COMMENT_EXCERPT_MAX_LINES,
  REVIEW_COMMENT_LIMIT,
} from "@reintersect/zero/mutations";
import { getContext, setContext } from "svelte";
import { toast } from "svelte-sonner";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";

const REVIEW_COMMENTS_KEY = Symbol("agent-review-comments");

const NO_COMMENTS: ReadonlyArray<ReviewComment> = [];
const NO_IDS: ReadonlySet<string> = new Set();

export type ReviewCommentInput = Omit<ReviewComment, "id" | "conversationId">;

export interface ReviewCommentsOptions {
  readonly conversationId: () => string | undefined;
  readonly onReveal?: (comment: ReviewComment) => void;
}

export interface ReviewReveal {
  readonly comment: ReviewComment;
  readonly nonce: number;
}

const boundedExcerpt = (excerpt: ReadonlyArray<string>) =>
  excerpt
    .slice(0, REVIEW_COMMENT_EXCERPT_MAX_LINES)
    .map((line) => line.slice(0, REVIEW_COMMENT_EXCERPT_LINE_MAX_LENGTH));

export class ReviewComments {
  readonly #options: ReviewCommentsOptions;
  readonly #query;
  readonly #add = useZeroMutation(() => ({
    mutator: mutators.reviewComment.add,
    errorMessage: m.agents_review_comment_save_failed(),
  }));
  readonly #edit = useZeroMutation(() => ({
    mutator: mutators.reviewComment.edit,
    errorMessage: m.agents_review_comment_save_failed(),
  }));
  readonly #remove = useZeroMutation(() => ({
    mutator: mutators.reviewComment.remove,
    errorMessage: m.agents_review_comment_remove_failed(),
  }));
  #taken = $state.raw(NO_IDS);
  #reveal = $state.raw<ReviewReveal>();
  #nonce = 0;
  readonly #saved = $derived.by((): ReadonlyArray<ReviewComment> => {
    const conversationId = this.#options.conversationId();

    return (
      this.#query.current?.filter((comment) => comment.conversationId === conversationId) ??
      NO_COMMENTS
    );
  });
  readonly #items = $derived(
    this.#taken.size === 0 ? this.#saved : this.#saved.filter(({ id }) => !this.#taken.has(id)),
  );

  constructor(options: ReviewCommentsOptions) {
    this.#options = options;
    this.#query = useZeroQuery(() => {
      const conversationId = options.conversationId();

      return conversationId === undefined
        ? undefined
        : queries.reviewComments.forConversation({ conversationId });
    });
  }

  get items() {
    return this.#items;
  }

  get revealRequest() {
    return this.#reveal;
  }

  add = (input: ReviewCommentInput) => {
    const conversationId = this.#options.conversationId();
    const body = input.body.trim();

    if (conversationId === undefined || body.length === 0) return undefined;

    if (this.#saved.length >= REVIEW_COMMENT_LIMIT) {
      toast.error(m.agents_review_comment_limit_reached({ limit: REVIEW_COMMENT_LIMIT }));

      return undefined;
    }

    const comment = {
      ...input,
      excerpt: boundedExcerpt(input.excerpt),
      body,
      id: createId(),
      conversationId,
    } satisfies ReviewComment;

    void this.#add.mutate(comment);

    return comment;
  };

  update = (id: string, body: string) => {
    const next = body.trim();

    if (next.length > 0) void this.#edit.mutate({ id, body: next });
  };

  remove = (id: string) => {
    void this.#remove.mutate({ ids: [id] });
  };

  take = () => {
    const taken = this.#items;

    if (taken.length === 0) return NO_COMMENTS;

    this.#taken = new Set([...this.#taken, ...taken.map(({ id }) => id)]);

    return taken;
  };

  restore = (comments: ReadonlyArray<ReviewComment>) => {
    const restored = new Set(comments.map(({ id }) => id));

    this.#taken = new Set([...this.#taken].filter((id) => !restored.has(id)));
  };

  discard = (comments: ReadonlyArray<ReviewComment>) => {
    if (comments.length === 0) return;

    void this.#remove
      .mutate({ ids: comments.map(({ id }) => id) })
      .finally(() => this.restore(comments));
  };

  reveal = (id: string) => {
    const comment = this.#items.find((candidate) => candidate.id === id);

    if (comment === undefined) return;

    this.#nonce += 1;
    this.#reveal = { comment, nonce: this.#nonce };
    this.#options.onReveal?.(comment);
  };

  consumeReveal = (nonce: number) => {
    if (this.#reveal?.nonce === nonce) this.#reveal = undefined;
  };
}

export const provideReviewComments = (options: ReviewCommentsOptions) =>
  setContext(REVIEW_COMMENTS_KEY, new ReviewComments(options));

export const useReviewComments = () => getContext<ReviewComments | undefined>(REVIEW_COMMENTS_KEY);
