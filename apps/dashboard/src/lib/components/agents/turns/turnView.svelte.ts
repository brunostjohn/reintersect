import type { WebSearchSource } from "@reintersect/background-jobs/ai";
import type { LiveItem } from "$lib/components/agents/live";
import type { AssistantMessageRow, MessageAttachment } from "$lib/components/agents/model";
import type { ConversationTurnsInputs, TurnView } from "./types";
import { Array, Option, Schema } from "effect";
import { assistantTranscriptSummary, getSendRevealDelayMs } from "$lib/components/agents/model";
import { useWorkingLine } from "$lib/hooks/useWorkingLine.svelte";
import { citationsOf, inlineAttachmentIdsOf, liveItemParts, liveTextParts } from "./liveParts";

const EMPTY_ITEMS: readonly LiveItem[] = [];

const EMPTY_PARTS: readonly unknown[] = [];

const EMPTY_ATTACHMENTS: readonly MessageAttachment[] = [];

const TimingSpan = Schema.Struct({
  startedAt: Schema.Number,
  finishedAt: Schema.optional(Schema.Number),
});

const decodeTiming = Schema.decodeUnknownOption(
  Schema.Struct({
    metadata: Schema.Struct({
      timing: Schema.Struct({
        ...TimingSpan.fields,
        steps: Schema.Array(TimingSpan),
        tools: Schema.optional(Schema.Record({ key: Schema.String, value: TimingSpan })),
      }),
    }),
  }),
);

interface TurnViewOptions {
  messageId: string;
  inputs: ConversationTurnsInputs;
  isLatest: () => boolean;
  message: () => AssistantMessageRow | undefined;
  continuesBelow: () => boolean;
}

export class ConversationTurnView implements TurnView {
  readonly messageId: string;
  readonly #inputs: ConversationTurnsInputs;
  readonly #isLatest;
  readonly #turnActive;
  readonly #chainsActive;
  readonly #continuesBelow;
  readonly #message;
  readonly #summary;
  readonly #timing;
  readonly #toolTiming;
  readonly #streaming;
  readonly #liveItemParts;
  readonly #liveTextParts;
  readonly #citations;
  readonly #inlineAttachmentIds;
  readonly #attachments;
  readonly #workingLine;
  #startedAt: number | undefined;
  #revealPending: boolean;
  #seededCreatedAt: number | undefined;

  constructor({ messageId, inputs, isLatest, message, continuesBelow }: TurnViewOptions) {
    this.messageId = messageId;
    this.#inputs = inputs;
    this.#isLatest = $derived(isLatest());
    this.#turnActive = $derived(this.#isLatest && !inputs.turnSettled());
    this.#chainsActive = $derived(this.#turnActive && !inputs.isCompactionPending());
    this.#continuesBelow = $derived(continuesBelow());
    this.#message = $derived(message());
    this.#summary = $derived(assistantTranscriptSummary(this.#message));
    this.#timing = $derived(
      Option.getOrUndefined(
        Option.map(decodeTiming(this.#message?.message), ({ metadata }) => metadata.timing),
      ),
    );
    this.#toolTiming = $derived(this.#timing?.tools);
    this.#streaming = $derived(this.#turnActive && inputs.chatStatus() === "streaming");
    this.#liveItemParts = $derived.by(() => {
      const live = inputs.live();

      return live === undefined
        ? EMPTY_PARTS
        : liveItemParts({ live, messageId, summary: this.#summary });
    });
    this.#liveTextParts = $derived.by(() => {
      const live = inputs.live();

      return live === undefined
        ? EMPTY_PARTS
        : liveTextParts({ live, messageId, summary: this.#summary });
    });
    this.#citations = $derived(
      new Map<string, WebSearchSource>(
        Array.map(
          [...(this.#summary?.citations ?? []), ...citationsOf(this.#liveItemParts)],
          (source) => [source.url, source] as const,
        ),
      ),
    );
    this.#inlineAttachmentIds = $derived(
      new Set<string>([
        ...(this.#summary?.inlineAttachmentIds ?? []),
        ...inlineAttachmentIdsOf(this.#liveTextParts),
      ]),
    );
    this.#attachments = $derived(this.#message?.attachments ?? EMPTY_ATTACHMENTS);
    this.#workingLine = useWorkingLine(() => ({
      messageId,
      createdAt: this.#message?.createdAt ?? this.#seededCreatedAt,
    }));

    this.#startedAt = $state(this.#timing?.startedAt);

    $effect.pre(() => {
      const startedAt = this.#timing?.startedAt;

      if (startedAt !== undefined) this.#startedAt = startedAt;
    });

    const revealDelayMs = getSendRevealDelayMs(messageId);

    this.#revealPending = $state(revealDelayMs !== undefined && revealDelayMs > 0);

    $effect(() => {
      if (!this.#revealPending) return;

      const timer = setTimeout(() => (this.#revealPending = false), revealDelayMs);

      return () => clearTimeout(timer);
    });
  }

  get isLatest() {
    return this.#isLatest;
  }

  get turnActive() {
    return this.#turnActive;
  }

  get chainsActive() {
    return this.#chainsActive;
  }

  get settled() {
    return !this.#turnActive;
  }

  get continuesBelow() {
    return this.#continuesBelow;
  }

  get message() {
    return this.#message;
  }

  get summary() {
    return this.#summary;
  }

  get timing() {
    return this.#timing;
  }

  get toolTiming() {
    return this.#toolTiming;
  }

  get startedAt() {
    return this.#startedAt;
  }

  get revealPending() {
    return this.#revealPending;
  }

  get streaming() {
    return this.#streaming;
  }

  get liveParts() {
    return this.#liveItemParts;
  }

  get citations() {
    return this.#citations;
  }

  get inlineAttachmentIds() {
    return this.#inlineAttachmentIds;
  }

  get attachments() {
    return this.#attachments;
  }

  liveItems(chainAnchor: number) {
    return this.#inputs.live()?.liveItems(this.messageId, chainAnchor) ?? EMPTY_ITEMS;
  }

  openChainPatch(chainAnchor: number) {
    return this.#inputs.live()?.openChainPatch(this.messageId, chainAnchor);
  }

  line(chainOrdinal: number) {
    return this.#workingLine.lineFor(chainOrdinal);
  }

  seedCreatedAt(createdAt: number) {
    this.#seededCreatedAt ??= createdAt;
  }
}
