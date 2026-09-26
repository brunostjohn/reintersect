import type { JSONContent } from "@tiptap/core";
import type { ThreadComposerState } from "./threadComposerState.svelte";
import { getContext, setContext } from "svelte";

const QUOTE_COMPOSER_CTX_KEY = "quoteComposerState";

const EMPTY_PARAGRAPH: JSONContent = { type: "paragraph" };

export type QuoteComposerTarget = { kind: "post" } | { kind: "thread"; rootReplyId: string };

export type QuoteInsert = (nodes: readonly JSONContent[]) => void;

export class QuoteComposerState {
  #threadComposer: ThreadComposerState;
  #composer: QuoteInsert | undefined;

  constructor(threadComposer: ThreadComposerState) {
    this.#threadComposer = threadComposer;
  }

  registerTopLevel(insert: QuoteInsert) {
    this.#composer = insert;
    return () => {
      if (this.#composer === insert) this.#composer = undefined;
    };
  }

  insertQuote(target: QuoteComposerTarget, node: JSONContent) {
    if (target.kind === "thread") this.#threadComposer.open(target.rootReplyId);
    else this.#threadComposer.replyToPost({ focus: false });

    this.#composer?.([node, EMPTY_PARAGRAPH]);
  }
}

export const provideQuoteComposer = (threadComposer: ThreadComposerState) =>
  setContext(QUOTE_COMPOSER_CTX_KEY, new QuoteComposerState(threadComposer));

export const useQuoteComposer = () =>
  getContext<QuoteComposerState | undefined>(QUOTE_COMPOSER_CTX_KEY);
