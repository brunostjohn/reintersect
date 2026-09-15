import type {
  PostReadBaseline,
  PostUnreadStateOptions,
  UnreadReplyRef,
} from "$lib/components/teams/postView/types";
import { SvelteMap } from "svelte/reactivity";

const findBoundary = (refs: readonly UnreadReplyRef[], precedes: (sortPath: string) => boolean) => {
  const search = (start: number, end: number): number => {
    if (start === end) return start;

    const middle = Math.floor((start + end) / 2);
    return precedes(refs[middle].sortPath) ? search(middle + 1, end) : search(start, middle);
  };
  return search(0, refs.length);
};

export class PostUnreadState {
  #baseline = $state.raw<PostReadBaseline>();
  readonly #observations = new SvelteMap<string, { settled: boolean }>();
  readonly #options;
  readonly #refs;
  readonly #unread;
  readonly #canObserve;
  readonly #aboveEnd;
  readonly #belowStart;

  constructor(options: PostUnreadStateOptions) {
    this.#options = options;
    this.#canObserve = $derived(options.viewport !== null);
    this.#refs = $derived(new Map(options.refs.map((ref) => [ref.replyId, ref])));
    this.#unread = $derived(
      options.ready && this.#baseline
        ? options.refs.filter((ref) => this.isUnread(ref.replyId))
        : [],
    );
    this.#aboveEnd = $derived.by(() => {
      const { viewport } = options;
      return viewport === null
        ? undefined
        : findBoundary(this.#unread, (sortPath) => sortPath < viewport.first.sortPath);
    });
    this.#belowStart = $derived.by(() => {
      const { viewport } = options;
      return viewport === null
        ? undefined
        : findBoundary(this.#unread, (sortPath) => sortPath <= viewport.last.sortPath);
    });

    $effect(() => {
      if (this.#baseline || !options.ready) return;

      this.#baseline = {
        postTime: options.postTime ?? 0,
        threadTimes: new Map(
          options.threads.map((thread) => [thread.commentId, thread.lastSeenSubreplyTime ?? 0]),
        ),
      };
    });
  }

  get initialized() {
    return this.#baseline !== undefined;
  }

  get ready() {
    return this.#options.ready && this.#baseline !== undefined;
  }

  get canObserve() {
    return this.ready && this.#canObserve;
  }

  get totalUnread() {
    return this.#unread.length;
  }

  get unreadAbove() {
    return this.#aboveEnd;
  }

  get unreadBelow() {
    return this.#belowStart === undefined ? undefined : this.#unread.length - this.#belowStart;
  }

  get previousUnread() {
    return this.#aboveEnd === undefined ? undefined : this.#unread[this.#aboveEnd - 1];
  }

  get nextUnread() {
    return this.#belowStart === undefined ? undefined : this.#unread[this.#belowStart];
  }

  wasUnread(replyId: string) {
    const ref = this.#refs.get(replyId);
    if (!(ref && this.#baseline)) return false;

    const time =
      ref.parentReplyId === null
        ? this.#baseline.postTime
        : (this.#baseline.threadTimes.get(ref.parentReplyId) ?? 0);
    return ref.createdAt > time;
  }

  isUnread(replyId: string) {
    return this.ready && this.wasUnread(replyId) && !this.#observations.has(replyId);
  }

  observe(replyId: string) {
    if (!this.isUnread(replyId)) return;

    const observation = { settled: false };
    this.#observations.set(replyId, observation);
    return (success: boolean) => {
      if (this.#observations.get(replyId) !== observation || observation.settled) return;

      observation.settled = success;
      if (!success) this.#observations.delete(replyId);
    };
  }
}
