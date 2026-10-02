import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { LiveSegmentRow } from "$lib/components/agents/live";
import type { AgentEventRow, AssistantMessageRow } from "$lib/components/agents/model";
import type { ConversationTurnsInputs } from "./types";
import { Array, Option, Order } from "effect";
import { untrack } from "svelte";
import { isPendingClientToolPart } from "$lib/components/agents/hooks";
import { assistantTranscriptSummary } from "$lib/components/agents/model";
import { liveItemParts } from "./liveParts";
import { PendingUserRows } from "./pendingUserRows.svelte";
import { ConversationTurnView } from "./turnView.svelte";

const EMPTY_ROWS: readonly LiveSegmentRow[] = [];

const TURN_VIEW_LIMIT = 48;

interface RootMessage {
  id: string;
  role: "user" | "assistant";
}

interface TurnEntry {
  view: ConversationTurnView;
  dispose: () => void;
}

const bySortPath = Order.mapInput(Order.string, (event: AgentEventRow) => event.sortPath);

const rootMessageOf = (event: AgentEventRow): Option.Option<RootMessage> => {
  if (event.userMessage) return Option.some({ id: event.userMessage.id, role: "user" });
  if (event.assistantMessage) {
    return Option.some({ id: event.assistantMessage.id, role: "assistant" });
  }

  return Option.none();
};

export class ConversationTurns {
  readonly #inputs: ConversationTurnsInputs;
  readonly #entries = new Map<string, TurnEntry>();
  #entriesConversationId: string | undefined;
  readonly #orderedRoots;
  readonly #messages;
  readonly #rootedIds;
  readonly #assistantMessages;
  readonly #lastUserMessageId;
  readonly #lastAssistantMessageId;
  readonly #latestMessageId;
  readonly #continuationHeads;
  readonly #tailRows;
  readonly #pendingRows;
  readonly #listTailRows;
  readonly #isAwaitingUser;

  constructor(inputs: ConversationTurnsInputs) {
    this.#inputs = inputs;
    this.#orderedRoots = $derived(Array.sort(inputs.rootEvents(), bySortPath));
    this.#messages = $derived(Array.filterMap(this.#orderedRoots, rootMessageOf));
    this.#rootedIds = $derived(new Set(Array.map(this.#messages, ({ id }) => id)));
    this.#assistantMessages = $derived(
      new Map(
        Array.filterMap(inputs.rootEvents(), ({ assistantMessage }) =>
          Option.map(Option.fromNullable(assistantMessage), (row) => [row.id, row] as const),
        ),
      ),
    );
    this.#lastUserMessageId = $derived(
      Array.findLast(this.#messages, ({ role }) => role === "user").pipe(
        Option.map(({ id }) => id),
        Option.getOrUndefined,
      ),
    );
    this.#lastAssistantMessageId = $derived(
      Array.findLast(this.#messages, ({ role }) => role === "assistant").pipe(
        Option.map(({ id }) => id),
        Option.getOrUndefined,
      ),
    );
    this.#latestMessageId = $derived(this.#messages.at(-1)?.id);
    this.#continuationHeads = $derived(
      new Set(
        Array.filterMap(this.#messages, ({ id, role }, index) =>
          role === "assistant" && this.#messages[index + 1]?.role === "assistant"
            ? Option.some(id)
            : Option.none(),
        ),
      ),
    );
    this.#tailRows = $derived.by(() => {
      const live = inputs.live();
      const messageId = this.#lastAssistantMessageId;

      return live === undefined || messageId === undefined ? EMPTY_ROWS : live.liveRows(messageId);
    });
    this.#pendingRows = new PendingUserRows({
      messages: inputs.pendingMessages,
      rootedIds: () => this.#rootedIds,
      latestSortPath: () => this.#orderedRoots.at(-1)?.sortPath,
    });
    this.#listTailRows = $derived<readonly AgentEventRow[]>(
      this.#pendingRows.rows.length === 0
        ? this.#tailRows
        : [...this.#tailRows, ...this.#pendingRows.rows],
    );
    this.#isAwaitingUser = $derived.by(() => {
      const messageId = this.#lastAssistantMessageId;

      if (messageId === undefined || messageId !== this.#latestMessageId) return false;

      const summary = assistantTranscriptSummary(this.#assistantMessages.get(messageId));

      return (
        (summary?.pendingClientTools.length ?? 0) > 0 ||
        this.#hasLivePendingClientTool(messageId, summary)
      );
    });
  }

  get lastUserMessageId() {
    return this.#lastUserMessageId;
  }

  get lastAssistantMessageId() {
    return this.#lastAssistantMessageId;
  }

  get isAwaitingUser() {
    return this.#isAwaitingUser;
  }

  get tailRows() {
    return this.#tailRows;
  }

  get listTailRows() {
    return this.#listTailRows;
  }

  view(messageId: string, rowMessage?: AssistantMessageRow | null) {
    const conversationId = untrack(this.#inputs.conversationId);

    if (conversationId !== this.#entriesConversationId) {
      this.dispose();
      this.#entriesConversationId = conversationId;
    }

    const entry = this.#entries.get(messageId) ?? untrack(() => this.#mount(messageId));

    this.#entries.delete(messageId);
    this.#entries.set(messageId, entry);
    untrack(() => this.#evictOverflow());

    if (rowMessage != null) entry.view.seedCreatedAt(rowMessage.createdAt);

    return entry.view;
  }

  dispose() {
    for (const entry of this.#entries.values()) entry.dispose();

    this.#entries.clear();
  }

  #mount(messageId: string) {
    const holder: { view?: ConversationTurnView } = {};
    const dispose = $effect.root(() => {
      holder.view = new ConversationTurnView({
        messageId,
        inputs: this.#inputs,
        isLatest: () => this.#latestMessageId === messageId,
        message: () => this.#assistantMessages.get(messageId),
        continuesBelow: () => this.#continuationHeads.has(messageId),
      });
    });
    const { view } = holder;

    if (view === undefined) throw new Error(`Turn view ${messageId} did not mount`);

    return { view, dispose };
  }

  #evictOverflow() {
    const overflow = this.#entries.size - TURN_VIEW_LIMIT;

    if (overflow <= 0) return;

    const latest = this.#lastAssistantMessageId;
    const evicted = Array.take(
      Array.filter([...this.#entries.keys()], (messageId) => messageId !== latest),
      overflow,
    );

    for (const messageId of evicted) {
      this.#entries.get(messageId)?.dispose();
      this.#entries.delete(messageId);
    }
  }

  #hasLivePendingClientTool(messageId: string, summary: TranscriptSummary | undefined) {
    const live = this.#inputs.live();

    if (live === undefined) return false;

    return liveItemParts({ live, messageId, summary }).some(isPendingClientToolPart);
  }
}
