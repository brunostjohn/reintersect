import type {
  PostReadBaseline,
  PostUnreadStateOptions,
} from "$lib/components/teams/postView/types";
import { SvelteMap } from "svelte/reactivity";

export class PostUnreadState {
  #baseline = $state.raw<PostReadBaseline>();
  readonly #observations = new SvelteMap<string, { settled: boolean }>();
  readonly #options;
  readonly #refs;
  readonly #unread;
  readonly #canObserve;

  constructor(options: PostUnreadStateOptions) {
    this.#options = options;
    this.#canObserve = $derived(options.viewport !== null);
    this.#refs = $derived(new Map(options.refs.map((ref) => [ref.replyId, ref])));
    this.#unread = $derived(
      options.ready && this.#baseline
        ? options.refs.filter((ref) => this.isUnread(ref.replyId))
        : [],
    );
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

  get firstUnread() {
    return this.#unread[0];
  }

  get unreadDirection() {
    const first = this.firstUnread;
    if (!first) return undefined;
    if (this.#options.viewportPosition === "before") return "below";
    if (this.#options.viewportPosition === "after") return "above";

    const { viewport } = this.#options;
    if (viewport === null) return undefined;

    return first.sortPath <= viewport.first.sortPath ? "above" : "below";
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
