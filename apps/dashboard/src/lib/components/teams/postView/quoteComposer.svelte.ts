import type { JSONContent } from "@tiptap/core";
import type { ThreadComposerState } from "./threadComposerState.svelte";
import { Option, Predicate } from "effect";
import { getContext, setContext } from "svelte";
import { on } from "svelte/events";
import { QUOTE_HANDOFF_EVENT, takeQuoteHandoff } from "./quoteHandoff";

const QUOTE_COMPOSER_CTX_KEY = "quoteComposerState";

const EMPTY_PARAGRAPH: JSONContent = { type: "paragraph" };

export type QuoteComposerTarget = { kind: "post" } | { kind: "thread"; rootReplyId: string };

export type QuoteInsert = (nodes: readonly JSONContent[]) => void;

export class QuoteComposerState {
  #threadComposer: ThreadComposerState;
  #postId: (() => string) | undefined;
  #composer: QuoteInsert | undefined;

  constructor(threadComposer: ThreadComposerState, postId?: () => string) {
    this.#threadComposer = threadComposer;
    this.#postId = postId;
  }

  registerTopLevel(insert: QuoteInsert) {
    this.#composer = insert;
    this.#consumeHandoff();

    const off = on(window, QUOTE_HANDOFF_EVENT, (event) => {
      if (Predicate.hasProperty(event, "detail") && event.detail === this.#postId?.()) {
        this.#consumeHandoff();
      }
    });

    return () => {
      off();
      if (this.#composer === insert) this.#composer = undefined;
    };
  }

  insertQuote(target: QuoteComposerTarget, node: JSONContent) {
    if (target.kind === "thread") this.#threadComposer.open(target.rootReplyId);
    else this.#threadComposer.replyToPost({ focus: false });

    this.#composer?.([node, EMPTY_PARAGRAPH]);
  }

  #consumeHandoff() {
    const postId = this.#postId?.();

    if (postId === undefined) return;

    const handoff = takeQuoteHandoff(postId);

    if (Option.isNone(handoff)) return;

    queueMicrotask(() => this.insertQuote({ kind: "post" }, handoff.value));
  }
}

export const provideQuoteComposer = (threadComposer: ThreadComposerState, postId?: () => string) =>
  setContext(QUOTE_COMPOSER_CTX_KEY, new QuoteComposerState(threadComposer, postId));

export const useQuoteComposer = () =>
  getContext<QuoteComposerState | undefined>(QUOTE_COMPOSER_CTX_KEY);
