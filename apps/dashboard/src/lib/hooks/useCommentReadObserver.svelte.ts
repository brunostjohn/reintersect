import type { Attachment } from "svelte/attachments";
import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { untrack } from "svelte";
import { usePostUnread } from "$lib/components/teams/postView/postUnread.svelte";
import { useReadMarkQueue } from "$lib/components/teams/postView/readMarkQueue.svelte";
import { useRowVisibility } from "$lib/components/zero";
import { useAppShellContext } from "$lib/stores/appShell.svelte";

class CommentReadObserverStore {
  readonly #unread = usePostUnread();
  readonly #queue = useReadMarkQueue();
  readonly #visibility = useRowVisibility();
  readonly #shell = useAppShellContext();
  readonly #comment;
  #attempted = false;
  #inViewport = $state(false);
  #threshold = $state(0.5);
  #target = $state<HTMLElement | null>(null);
  readonly #measuredTarget = $derived.by(() => {
    const target = this.#target;
    if (!(target && this.#unread.ready && this.#unread.wasUnread(this.#comment().id))) return null;

    return target;
  });

  readonly #attachment: Attachment<HTMLElement> = (target) => {
    this.#target = target;
    return () => {
      if (this.#target === target) this.#target = null;
    };
  };

  constructor(getComment: () => ConversationEventReply, getEnabled: () => boolean) {
    this.#comment = getComment;

    $effect(() => {
      const target = this.#measuredTarget;
      const root = this.#shell.mainContent;
      if (!(target && root)) return;

      const measure = () => untrack(() => this.#measure(target, root));
      measure();
      const resize = new ResizeObserver(measure);
      resize.observe(target);
      resize.observe(root);
      return () => resize.disconnect();
    });

    $effect(() => {
      const target = this.#measuredTarget;
      const root = this.#shell.mainContent;
      if (!(target && root)) return;

      this.#visibility?.viewportInsets;
      untrack(() => this.#measure(target, root));
    });

    $effect(() => {
      const comment = getComment();
      if (!(this.#unread.canObserve && this.#unread.wasUnread(comment.id))) return;
      if (!(this.#target && getEnabled() && this.#visibility)) return;

      const insets = this.#visibility.viewportInsets;
      const stopObserving = this.#visibility.observe(
        this.#target,
        (visible) => {
          const entered = visible && !this.#inViewport;
          this.#inViewport = visible;
          if (!visible) this.#attempted = false;
          if (entered && this.#queue?.canMarkRead) this.#reportRead();
        },
        {
          rootMargin: `-${insets.top}px 0px -${insets.bottom}px 0px`,
          threshold: this.#threshold,
        },
      );
      return () => {
        this.#inViewport = false;
        this.#attempted = false;
        stopObserving();
      };
    });

    $effect(() => {
      if (getEnabled() && this.#inViewport && this.#queue?.canMarkRead) {
        untrack(() => this.#reportRead());
      }
    });
  }

  #measure(target: HTMLElement, root: HTMLElement) {
    const insets = this.#visibility?.viewportInsets ?? { top: 0, bottom: 0 };
    const { height } = target.getBoundingClientRect();
    const available = Math.max(0, root.clientHeight - insets.top - insets.bottom);
    this.#threshold =
      height > 0 && available > 0 ? (0.5 * Math.min(height, available)) / height : 0.5;
  }

  #reportRead() {
    if (this.#attempted) return;
    const comment = this.#comment();
    const settle = untrack(() =>
      this.#unread.canObserve ? this.#unread.observe(comment.id) : undefined,
    );
    if (!settle) return;
    this.#attempted = true;

    this.#queue?.report(
      { id: comment.id, createdAt: comment.createdAt, repliesToId: comment.repliesToId },
      settle,
    );
  }

  get seen() {
    return this.#unread.ready && !this.#unread.isUnread(this.#comment().id);
  }

  get loaded() {
    return this.#unread.ready;
  }

  get attachment() {
    return this.#attachment;
  }
}

export const useCommentReadObserver = (
  getComment: () => ConversationEventReply,
  getEnabled: () => boolean = () => true,
) => new CommentReadObserverStore(getComment, getEnabled);
