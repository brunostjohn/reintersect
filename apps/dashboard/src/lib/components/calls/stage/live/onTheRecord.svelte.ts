import type { JSONContent } from "@tiptap/core";
import type { CallTranscriptLine } from "$lib/components/calls/types";
import { Option } from "effect";
import { getContext, setContext } from "svelte";
import {
  buildRecordDraft,
  EMPTY_RECORD_DRAFT,
  fullTrim,
  isTrimmed,
  keptStartMs,
  moveTrim,
  quoteDocument,
  type RecordDraft,
  type RecordEdge,
  type RecordQuoteTarget,
  type RecordTrim,
  recordQuoteNode,
} from "./recordDraft";

export type RecordPhase = "idle" | "posting" | "posted" | "failed";

export type RecordDestination = "conversation" | "chat";

export type RecordOpenVia = "key" | "menu";

export interface OnTheRecordActions {
  postToConversation(node: JSONContent): Promise<boolean>;
}

interface RecordConversationCopy {
  readonly post: string;
  readonly posted: string;
}

export interface RecordTarget extends RecordQuoteTarget {
  readonly actions: OnTheRecordActions;
  readonly conversationCopy?: RecordConversationCopy;
}

export interface OnTheRecordOptions {
  readonly enabled: () => boolean;
  readonly transcript: () => readonly CallTranscriptLine[];
  readonly target: () => RecordTarget | null;
  readonly dropInChat: (body: JSONContent) => Promise<boolean>;
  readonly onOpened?: (via: RecordOpenVia) => void;
}

interface RecordDeliveryOptions {
  readonly destination: RecordDestination;
  readonly quote: JSONContent;
  readonly target: RecordTarget;
}

export const RECORD_POSTED_CLOSE_MS = 1600;

const RECORD_CONTEXT_KEY = Symbol("on-the-record");

export class OnTheRecord {
  readonly #options: OnTheRecordOptions;
  #open = $state(false);
  #draft = $state.raw<RecordDraft>(EMPTY_RECORD_DRAFT);
  #trim = $state.raw<RecordTrim>(fullTrim(EMPTY_RECORD_DRAFT));
  #phase = $state<RecordPhase>("idle");
  #destination = $state<RecordDestination | null>(null);
  #generation = 0;
  #closeTimer: ReturnType<typeof setTimeout> | undefined;

  readonly #available: boolean;
  readonly #startMs = $derived(Option.getOrNull(keptStartMs(this.#draft, this.#trim)));
  readonly #trimmed = $derived(isTrimmed(this.#draft, this.#trim));

  constructor(options: OnTheRecordOptions) {
    this.#options = options;
    this.#available = $derived(options.enabled() && options.target() !== null);
  }

  get available() {
    return this.#available;
  }

  get open() {
    return this.#open && this.#available;
  }

  get draft() {
    return this.#draft;
  }

  get trim() {
    return this.#trim;
  }

  get phase() {
    return this.#phase;
  }

  get destination() {
    return this.#destination;
  }

  get conversationCopy() {
    return this.#options.target()?.conversationCopy;
  }

  get empty() {
    return this.#draft.wordCount === 0;
  }

  get trimmed() {
    return this.#trimmed;
  }

  get startMs() {
    return this.#startMs;
  }

  get locked() {
    return this.#phase === "posting" || this.#phase === "posted";
  }

  show = (via: RecordOpenVia) => {
    if (!this.#available) return;

    this.#reset();
    this.#draft = buildRecordDraft(this.#options.transcript());
    this.#trim = fullTrim(this.#draft);
    this.#open = true;
    this.#options.onOpened?.(via);
  };

  close = () => {
    if (this.#phase === "posting") return;

    this.#reset();
    this.#open = false;
  };

  toggle = (via: RecordOpenVia) => {
    if (this.open) this.close();
    else this.show(via);
  };

  trimTo = (edge: RecordEdge, index: number) => {
    if (this.locked || this.empty) return;

    this.#trim = moveTrim({ trim: this.#trim, edge, to: index, wordCount: this.#draft.wordCount });
    if (this.#phase === "failed") this.#phase = "idle";
  };

  step = (edge: RecordEdge, delta: number) => this.trimTo(edge, this.#trim[edge] + delta);

  post = async (destination: RecordDestination) => {
    const target = this.#options.target();

    if (!this.open || this.locked || this.empty || target === null) return;

    const generation = this.#generation;
    const node = recordQuoteNode({ draft: this.#draft, trim: this.#trim, target });

    this.#destination = destination;
    this.#phase = "posting";

    const posted = await Option.match(node, {
      onNone: () => Promise.resolve(false),
      onSome: (quote) => this.#deliver({ destination, quote, target }),
    });

    if (generation !== this.#generation) return;

    this.#phase = posted ? "posted" : "failed";
    if (posted) this.#closeTimer = setTimeout(this.close, RECORD_POSTED_CLOSE_MS);
  };

  #deliver({ destination, quote, target }: RecordDeliveryOptions) {
    if (destination === "conversation") {
      return target.actions.postToConversation(quote).catch(() => false);
    }

    return this.#options.dropInChat(quoteDocument(quote)).catch(() => false);
  }

  #reset() {
    clearTimeout(this.#closeTimer);
    this.#generation += 1;
    this.#phase = "idle";
    this.#destination = null;
  }
}

export const provideOnTheRecord = (options: OnTheRecordOptions) =>
  setContext(RECORD_CONTEXT_KEY, new OnTheRecord(options));

export const useOnTheRecord = () => getContext<OnTheRecord | undefined>(RECORD_CONTEXT_KEY);
