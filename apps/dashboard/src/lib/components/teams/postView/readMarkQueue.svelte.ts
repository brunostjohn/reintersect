import type { MutatorResultDetails } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useDebounce } from "runed";
import { getContext, setContext } from "svelte";
import { on } from "svelte/events";
import { beforeNavigate } from "$app/navigation";
import { useZero } from "$lib/components/zero";
import { useWindowFocus } from "$lib/hooks/useWindowFocus.svelte";
import { useIsIdle } from "$lib/stores/idle.svelte";

const READ_MARK_QUEUE_CTX_KEY = "readMarkQueue";

const FLUSH_DEBOUNCE_MS = 1000;
const FLUSH_MAX_WAIT_MS = 5000;
const THREADS_PER_MUTATION = 200;

interface PendingWatermark {
  seenId: string;
  seenTime: number;
}

interface PendingPostWatermark extends PendingWatermark {
  subscriberId: string;
}

interface ReportedComment {
  id: string;
  createdAt: number;
  repliesToId: string | null;
}

interface PendingReadMarks {
  postId: string;
  post: PendingPostWatermark | null;
  threads: Map<string, PendingWatermark>;
}

class ReadMarkQueue {
  #z = useZero();
  #windowFocus = useWindowFocus();
  #idle = useIsIdle(60_000);
  #getPostId: () => string;
  #debouncedFlush = useDebounce(() => this.flush(), FLUSH_DEBOUNCE_MS);

  #pendingPostId: string | null = null;
  #post: PendingPostWatermark | null = null;
  readonly #threads = new Map<string, PendingWatermark>();
  #firstPendingAt: number | null = null;
  #failedFlushes = 0;

  constructor(getPostId: () => string) {
    this.#getPostId = getPostId;
  }

  get canMarkRead() {
    return this.#windowFocus.value && !this.#idle.current;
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
      this.#post = {
        ...seen,
        subscriberId: this.#post?.subscriberId ?? createId(),
      };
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

    const postId = this.#pendingPostId;
    const post = this.#post;
    const threadEntries = [...this.#threads];

    this.#pendingPostId = null;
    this.#post = null;
    this.#threads.clear();
    this.#firstPendingAt = null;

    const chunkCount = Math.max(1, Math.ceil(threadEntries.length / THREADS_PER_MUTATION));
    const chunks = Array.from({ length: chunkCount }, (_, index) =>
      threadEntries.slice(index * THREADS_PER_MUTATION, (index + 1) * THREADS_PER_MUTATION),
    );

    for (const chunk of chunks) {
      this.#sendBatch({
        postId,
        post,
        threads: new Map(chunk),
      });
    }
  }

  #sendBatch(pending: PendingReadMarks) {
    const threads = [...pending.threads].map(([commentId, seen]) => ({
      commentId,
      seenSubreplyId: seen.seenId,
      subscriberId: createId(),
    }));

    const mutation = this.#z.tryMutate(
      mutators.comment.markManyAsRead({
        postId: pending.postId,
        threads,
        ...(pending.post === null
          ? {}
          : {
              post: {
                seenReplyId: pending.post.seenId,
                subscriberId: pending.post.subscriberId,
              },
            }),
      }),
    );

    if (mutation === undefined) {
      this.#restoreForRetry(pending);
      return;
    }

    const restoreFailedBatch = (settled: MutatorResultDetails) => {
      if (settled.type === "error") this.#restoreForRetry(pending);
      else this.#failedFlushes = 0;
    };

    void mutation.server.then(restoreFailedBatch, () => this.#restoreForRetry(pending));
  }

  #restoreForRetry(pending: PendingReadMarks) {
    this.#failedFlushes += 1;
    this.#restore(pending);
    if (this.#failedFlushes === 1) this.#debouncedFlush();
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
