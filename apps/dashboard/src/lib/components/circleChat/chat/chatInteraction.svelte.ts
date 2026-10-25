import type { JSONContent } from "@tiptap/core";
import type { ChatReplyTarget, ChatSurface } from "$lib/components/chatSurface/types";
import type { ReplyWithContent } from "$lib/components/circleChat/quotes/types";
import type { ChatFocusDepth } from "./chatFocusDepth";
import type { PaneIntent } from "./paneIntent";
import { Array, Order } from "effect";
import { createContext, untrack } from "svelte";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import { createCircleChatSurface } from "$lib/components/chatSurface/circleSurface.svelte";
import { CIRCLE_PANE_PARAM } from "$lib/components/circleChat/shell/circleViews";
import { focusDepths } from "./chatFocusDepth";

export type { ChatReplyTarget };

export type ChatFocusSource = "label" | "tag" | "loop_strip";

export type ConversationOpenSource =
  | "label"
  | "tag"
  | "anchor"
  | "reply_line"
  | "message_action"
  | "conversations_list"
  | "recent_rail"
  | "pane_link"
  | "proactive"
  | "agreed_nudge"
  | "app_log"
  | "voice_memo_topic";

export type ChatEmphasis = "full" | "previewDimmed" | "focusDimmed";

const PREVIEW_INTENT_MS = 120;

const FOCUS_RETURN_SETTLE_MS = 320;

const NO_DEPTHS: ReadonlyMap<string, ChatFocusDepth> = new Map();

const inDocumentOrder = Order.make<HTMLElement>((first, second) => {
  if (first === second) return 0;

  return first.compareDocumentPosition(second) === Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
});

export interface ChatRowOrderItem {
  readonly key: string;
  readonly conversationId: string | null;
}

export interface ChatListBinding {
  readonly jumpToMessage: (messageId: string) => void;
  readonly revealMessage?: (messageId: string) => void;
  readonly editLastOwnMessage: () => boolean;
  readonly rowOrder?: () => ReadonlyArray<ChatRowOrderItem>;
}

export interface ChatInteractionOptions {
  readonly teamId?: () => string;
  readonly teamSlug?: () => string;
  readonly postId?: () => string | undefined;
  readonly surface?: ChatSurface;
  readonly onOpenConversation?: (postId: string) => void;
  readonly paneIntent?: () => PaneIntent | undefined;
}

const NO_CIRCLE = () => "";

const NO_POST = () => undefined;

class ChatInteraction {
  readonly #options: ChatInteractionOptions;
  readonly #teamId: () => string;
  readonly #teamSlug: () => string;
  readonly #surface: ChatSurface;
  #focused = $state.raw<ReadonlyArray<string>>([]);
  #preview = $state<string | null>(null);
  #replyTarget = $state.raw<ChatReplyTarget | null>(null);
  #list = $state.raw<ChatListBinding | null>(null);
  #composer = $state.raw<ReplyWithContent | null>(null);
  #previewIntent: ReturnType<typeof setTimeout> | undefined;
  #returnSettle: ReturnType<typeof setTimeout> | undefined;
  #returnDepths = $state.raw(NO_DEPTHS);
  readonly #rows = new Set<HTMLElement>();
  #rowsVersion = $state(0);
  #rowsUnread = false;
  #depths = $derived.by(() => {
    const focused = this.#focused;
    if (focused.length === 0) return NO_DEPTHS;

    const rows = this.#list?.rowOrder?.() ?? this.#mountedOrder();
    const depths = focusDepths(
      Array.map(
        rows,
        ({ conversationId }) => conversationId !== null && focused.includes(conversationId),
      ),
    );

    return new Map(
      Array.zip(
        Array.map(rows, ({ key }) => key),
        depths,
      ),
    );
  });

  constructor(options: ChatInteractionOptions) {
    this.#options = options;
    this.#teamId = options.teamId ?? NO_CIRCLE;
    this.#teamSlug = options.teamSlug ?? NO_CIRCLE;
    this.#surface =
      options.surface ??
      createCircleChatSurface({
        teamId: this.#teamId,
        teamSlug: this.#teamSlug,
        postId: options.postId ?? NO_POST,
      });
  }

  get paneIntent() {
    return this.#options.paneIntent?.();
  }

  get teamId() {
    return this.#teamId();
  }

  get teamSlug() {
    return this.#teamSlug();
  }

  get surface() {
    return this.#surface;
  }

  get focusedConversationIds() {
    return this.#focused;
  }

  get previewConversationId() {
    return this.#preview;
  }

  get focusing() {
    return this.#focused.length > 0 || this.#preview !== null;
  }

  get replyTarget() {
    return this.#replyTarget;
  }

  isFocused = (conversationId: string) => this.#focused.includes(conversationId);

  isReplyTarget = (messageId: string) => this.#replyTarget?.messageId === messageId;

  depthOf = (rowKey: string) => this.#depths.get(rowKey);

  returnDepthOf = (rowKey: string) => this.#returnDepths.get(rowKey);

  #mountedOrder = () => {
    this.#rowsUnread = false;
    void this.#rowsVersion;

    return Array.map(
      Array.sort(this.#rows, inDocumentOrder),
      ({ dataset }): ChatRowOrderItem => ({
        key: dataset.chatRow ?? "",
        conversationId: dataset.chatConversation ?? null,
      }),
    );
  };

  #rowsChanged() {
    if (this.#rowsUnread) return;

    this.#rowsUnread = true;
    this.#rowsVersion = untrack(() => this.#rowsVersion) + 1;
  }

  trackRow = (row: HTMLElement) => {
    this.#rows.add(row);
    this.#rowsChanged();

    return () => {
      this.#rows.delete(row);
      this.#rowsChanged();
    };
  };

  emphasis = (conversationId: string | null): ChatEmphasis => {
    if (this.#focused.length > 0) {
      return conversationId !== null && this.isFocused(conversationId) ? "full" : "focusDimmed";
    }
    if (this.#preview === null || conversationId === this.#preview) return "full";

    return "previewDimmed";
  };

  #setFocused = (conversationIds: ReadonlyArray<string>) => {
    const returning = this.#focused.length > 0 && conversationIds.length === 0;

    clearTimeout(this.#previewIntent);
    clearTimeout(this.#returnSettle);
    this.#returnDepths = returning ? this.#depths : NO_DEPTHS;
    this.#focused = conversationIds;
    this.#preview = null;

    if (returning) {
      this.#returnSettle = setTimeout(
        () => (this.#returnDepths = NO_DEPTHS),
        FOCUS_RETURN_SETTLE_MS,
      );
    }
  };

  focus = (conversationIds: ReadonlyArray<string>, via: ChatFocusSource) => {
    this.#setFocused(conversationIds);

    if (conversationIds.length > 0) {
      analytics.capture("circle_chat_focus_used", { target_circle_id: this.teamId, via });
    }
  };

  toggleFocus = (conversationId: string, via: ChatFocusSource) => {
    const only = this.#focused.length === 1 && this.isFocused(conversationId);

    this.focus(only ? [] : [conversationId], via);
  };

  clearFocus = () => this.#setFocused([]);

  preview = (conversationId: string, active: boolean) => {
    clearTimeout(this.#previewIntent);

    if (active) {
      this.#previewIntent = setTimeout(() => (this.#preview = conversationId), PREVIEW_INTENT_MS);
    } else if (this.#preview === conversationId) this.#preview = null;
  };

  reply = (target: ChatReplyTarget) => {
    this.#replyTarget = target;
  };

  clearReply = () => {
    this.#replyTarget = null;
  };

  dismissOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (event.target instanceof HTMLElement && event.target.isContentEditable) return;

    if (this.focusing) this.clearFocus();
    else this.clearReply();
  };

  openConversation = (postId: string, from: ConversationOpenSource) => {
    analytics.capture("circle_chat_conversation_opened", { target_circle_id: this.teamId, from });

    if (this.#options.onOpenConversation) {
      this.#options.onOpenConversation(postId);
      return;
    }

    const url = new URL(page.url);
    url.searchParams.set(CIRCLE_PANE_PARAM, postId);
    void goto(url, { keepFocus: true, noScroll: true });
  };

  bindList = (binding: ChatListBinding) => {
    this.#list = binding;

    return () => {
      if (this.#list === binding) this.#list = null;
    };
  };

  jumpToMessage = (messageId: string) => {
    this.#list?.jumpToMessage(messageId);
  };

  revealMessage = (messageId: string) => {
    const list = this.#list;

    if (list?.revealMessage === undefined) list?.jumpToMessage(messageId);
    else list.revealMessage(messageId);
  };

  editLastOwnMessage = () => this.#list?.editLastOwnMessage() ?? false;

  bindComposer = (insert: ReplyWithContent) => {
    this.#composer = insert;

    return () => {
      if (this.#composer === insert) this.#composer = null;
    };
  };

  insertIntoComposer = (content: ReadonlyArray<JSONContent>) => this.#composer?.(content);
}

export type { ChatInteraction };

const [getChatInteraction, setChatInteraction] = createContext<ChatInteraction>();

export const provideChatInteraction = (options: ChatInteractionOptions) =>
  setChatInteraction(new ChatInteraction(options));

export const useChatInteraction = () => getChatInteraction();
