import type { MutatorResultDetails } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useDebounce } from "runed";
import { getContext, setContext } from "svelte";
import { on } from "svelte/events";
import { beforeNavigate } from "$app/navigation";
import { useZero } from "$lib/components/zero";

const READ_MARK_QUEUE_CTX_KEY = "readMarkQueue";

const FLUSH_DEBOUNCE_MS = 1000;
const FLUSH_MAX_WAIT_MS = 5000;

interface PendingWatermark {
  seenId: string;
  seenTime: number;
}

interface ReportedComment {
  id: string;
  createdAt: number;
  repliesToId: string | null;
}

interface PendingReadMarks {
  postId: string;
  post: PendingWatermark | null;
  threads: Map<string, PendingWatermark>;
}

class ReadMarkQueue {
  #z = useZero();
  #getPostId: () => string;
  #debouncedFlush = useDebounce(() => this.flush(), FLUSH_DEBOUNCE_MS);

  #pendingPostId: string | null = null;
  #post: PendingWatermark | null = null;
  readonly #threads = new Map<string, PendingWatermark>();
  #firstPendingAt: number | null = null;

  constructor(getPostId: () => string) {
    this.#getPostId = getPostId;
  }

  report(comment: ReportedComment) {
    if (this.#pendingPostId !== null && this.#pendingPostId !== this.#getPostId()) {
      this.flush();
    }
    this.#pendingPostId ??= this.#getPostId();

    const seen = { seenId: comment.id, seenTime: comment.createdAt };
    if (comment.repliesToId !== null) {
      const current = this.#threads.get(comment.repliesToId);
      if (current === undefined || current.seenTime < seen.seenTime) {
        this.#threads.set(comment.repliesToId, seen);
      }
    } else if (this.#post === null || this.#post.seenTime < seen.seenTime) {
      this.#post = seen;
    }

    this.#firstPendingAt ??= Date.now();
    if (Date.now() - this.#firstPendingAt >= FLUSH_MAX_WAIT_MS) {
      this.flush();
      return;
    }
    this.#debouncedFlush();
  }

  #restore({ postId, post, threads }: PendingReadMarks) {
    if (this.#pendingPostId !== null && this.#pendingPostId !== postId) this.flush();

    this.#pendingPostId = postId;
    if (post !== null && (this.#post === null || this.#post.seenTime < post.seenTime)) {
      this.#post = post;
    }

    for (const [commentId, seen] of threads) {
      const current = this.#threads.get(commentId);
      if (current === undefined || current.seenTime < seen.seenTime) {
        this.#threads.set(commentId, seen);
      }
    }

    this.#firstPendingAt ??= Date.now();
  }

  flush() {
    if (this.#pendingPostId === null) return;

    const pending = {
      postId: this.#pendingPostId,
      post: this.#post,
      threads: new Map(this.#threads),
    } satisfies PendingReadMarks;
    const threads = [...pending.threads].map(([commentId, seen]) => ({
      commentId,
      seenSubreplyId: seen.seenId,
      subscriberId: createId(),
    }));

    this.#pendingPostId = null;
    this.#post = null;
    this.#threads.clear();
    this.#firstPendingAt = null;

    const { server } = this.#z.mutate(
      mutators.comment.markManyAsRead({
        postId: pending.postId,
        threads,
        ...(pending.post === null
          ? {}
          : { post: { seenReplyId: pending.post.seenId, subscriberId: createId() } }),
      }),
    );

    const restoreFailedBatch = (result: MutatorResultDetails) => {
      if (result.type === "error") this.#restore(pending);
    };

    void server.then(restoreFailedBatch, () => this.#restore(pending));
  }
}

export const provideReadMarkQueue = (getPostId: () => string) => {
  const queue = setContext(READ_MARK_QUEUE_CTX_KEY, new ReadMarkQueue(getPostId));

  beforeNavigate(() => queue.flush());

  $effect(() => {
    const offVisibility = on(document, "visibilitychange", () => {
      if (document.hidden) queue.flush();
    });
    const offPageHide = on(window, "pagehide", () => queue.flush());

    return () => {
      offVisibility();
      offPageHide();
      queue.flush();
    };
  });

  return queue;
};

export const useReadMarkQueue = () =>
  getContext<ReadMarkQueue | undefined>(READ_MARK_QUEUE_CTX_KEY);
