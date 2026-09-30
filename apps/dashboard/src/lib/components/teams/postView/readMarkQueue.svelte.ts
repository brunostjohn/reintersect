import type { MutatorResultDetails } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { Array as EffectArray } from "effect";
import { useDebounce } from "runed";
import { getContext, setContext } from "svelte";
import { on } from "svelte/events";
import { beforeNavigate } from "$app/navigation";
import { useZero } from "$lib/components/zero";
import { useWindowFocus } from "$lib/hooks/useWindowFocus.svelte";
import { useAppShellContext } from "$lib/stores/appShell.svelte";
import { useAppStartup } from "$lib/stores/appStartup.svelte";
import { useIsIdle } from "$lib/stores/idle.svelte";

const READ_MARK_QUEUE_CTX_KEY = "readMarkQueue";

const FLUSH_DEBOUNCE_MS = 1000;
const FLUSH_MAX_WAIT_MS = 5000;
const THREADS_PER_MUTATION = 200;
const WHEEL_READ_WINDOW_MS = 1500;

type ReadMarkSettled = (success: boolean) => void;

interface SeenWatermark {
  seenId: string;
  seenTime: number;
}

interface PendingWatermark extends SeenWatermark {
  callbacks: ReadonlyArray<ReadMarkSettled>;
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
  threads: ReadonlyArray<readonly [string, PendingWatermark]>;
  retryCount: number;
}

interface RecordWatermarkOptions {
  seen: SeenWatermark;
  callbacks: ReadonlyArray<ReadMarkSettled>;
}

interface RecordThreadWatermarkOptions extends RecordWatermarkOptions {
  commentId: string;
}

class ReadMarkQueue {
  #z = useZero();
  #windowFocus = useWindowFocus();
  #idle = useIsIdle(60_000);
  #shell = useAppShellContext();
  #startup = useAppStartup();
  #visible = $state(false);
  #wheelActive = $state(false);
  #wheelTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #postId;
  #debouncedFlush = useDebounce(() => this.flush(), FLUSH_DEBOUNCE_MS);

  #pendingPostId: string | null = null;
  #post: PendingPostWatermark | null = null;
  readonly #threads = new Map<string, PendingWatermark>();
  readonly #retryBatches: PendingReadMarks[] = [];
  #firstPendingAt: number | null = null;

  constructor(getPostId: () => string) {
    this.#postId = $derived(getPostId());

    $effect(() => {
      void this.#postId;
      const viewport = this.#shell.mainContent;
      this.#updateVisibility();

      const offWheel = viewport && on(viewport, "wheel", this.#handleWheel, { passive: true });
      const offVisibility = on(document, "visibilitychange", this.#updateVisibility);

      return () => {
        offWheel?.();
        offVisibility();
        this.#stopWheel();
      };
    });
  }

  #stopWheel = () => {
    clearTimeout(this.#wheelTimer);
    this.#wheelActive = false;
  };

  #updateVisibility = () => {
    this.#visible = document.visibilityState === "visible";
    this.#stopWheel();
  };

  #handleWheel = (event: WheelEvent) => {
    if (!event.isTrusted || event.ctrlKey || event.deltaY === 0 || !this.#visible) return;

    clearTimeout(this.#wheelTimer);
    this.#wheelActive = true;
    this.#wheelTimer = setTimeout(this.#stopWheel, WHEEL_READ_WINDOW_MS);
  };

  get canMarkRead() {
    return (
      !this.#startup?.pending &&
      this.#visible &&
      (this.#wheelActive || (this.#windowFocus.value && !this.#idle.current))
    );
  }

  report(comment: ReportedComment, onSettled?: ReadMarkSettled) {
    if (this.#pendingPostId !== null && this.#pendingPostId !== this.#postId) {
      this.flush();
    }
    this.#pendingPostId ??= this.#postId;

    const seen = { seenId: comment.id, seenTime: comment.createdAt };
    const callbacks = EffectArray.fromNullable(onSettled);
    if (comment.repliesToId !== null) {
      this.#recordThread({ commentId: comment.repliesToId, seen, callbacks });
    } else {
      this.#recordPost({ seen, callbacks });
    }

    this.#firstPendingAt ??= Date.now();
    if (Date.now() - this.#firstPendingAt >= FLUSH_MAX_WAIT_MS) {
      this.flush();
      return;
    }
    this.#debouncedFlush();
  }

  #recordThread({ commentId, seen, callbacks }: RecordThreadWatermarkOptions) {
    const current = this.#threads.get(commentId);
    if (current === undefined) {
      this.#threads.set(commentId, { ...seen, callbacks });
      return;
    }
    if (callbacks.length === 0 && current.seenTime >= seen.seenTime) return;

    this.#threads.set(commentId, {
      ...(current.seenTime < seen.seenTime ? seen : current),
      callbacks: [...current.callbacks, ...callbacks],
    });
  }

  #recordPost({ seen, callbacks }: RecordWatermarkOptions) {
    if (this.#post === null) {
      this.#post = { ...seen, subscriberId: createId(), callbacks };
      return;
    }
    if (callbacks.length === 0 && this.#post.seenTime >= seen.seenTime) return;

    this.#post = {
      ...(this.#post.seenTime < seen.seenTime ? seen : this.#post),
      subscriberId: this.#post.subscriberId,
      callbacks: [...this.#post.callbacks, ...callbacks],
    };
  }

  flush() {
    const retryBatches = this.#retryBatches.splice(0);

    if (this.#pendingPostId !== null) {
      const postId = this.#pendingPostId;
      const post = this.#post;
      const threadEntries = [...this.#threads].toSorted(
        ([, left], [, right]) => right.seenTime - left.seenTime,
      );

      this.#pendingPostId = null;
      this.#post = null;
      this.#threads.clear();
      this.#firstPendingAt = null;

      const chunkCount = Math.max(1, Math.ceil(threadEntries.length / THREADS_PER_MUTATION));
      const chunks = Array.from({ length: chunkCount }, (_, index) =>
        threadEntries.slice(index * THREADS_PER_MUTATION, (index + 1) * THREADS_PER_MUTATION),
      );

      for (const [index, chunk] of chunks.entries()) {
        this.#sendBatch({
          postId,
          post: index === 0 ? post : null,
          threads: chunk,
          retryCount: 0,
        });
      }
    }

    for (const pending of retryBatches) {
      this.#sendBatch(pending);
    }
  }

  #sendBatch(pending: PendingReadMarks) {
    const threads = pending.threads.map(([commentId, seen]) => ({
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
      this.#handleBatchFailure(pending);
      return;
    }

    const settleBatch = (settled: MutatorResultDetails) => {
      if (settled.type === "error") {
        this.#handleBatchFailure(pending);
        return;
      }
      this.#settlePending(pending, true);
    };

    void mutation.server.then(settleBatch, () => this.#handleBatchFailure(pending));
  }

  #handleBatchFailure(pending: PendingReadMarks) {
    if (pending.retryCount > 0) {
      this.#settlePending(pending, false);
      return;
    }

    this.#retryBatches.push({ ...pending, retryCount: 1 });
    this.#debouncedFlush();
  }

  #settlePending({ post, threads }: PendingReadMarks, success: boolean) {
    const callbacks = [
      ...(post?.callbacks ?? []),
      ...threads.flatMap(([, thread]) => thread.callbacks),
    ];

    for (const callback of callbacks) {
      callback(success);
    }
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
