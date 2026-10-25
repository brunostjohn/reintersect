import type { AppInvocationRow } from "$lib/components/circleChat/apps/invocations/types";
import type { ChatNeighbour } from "./chatGrouping";
import { Array, Option, pipe } from "effect";
import { AppInvocationRowHeights } from "$lib/components/circleChat/apps/invocations/appInvocationRowHeights.svelte";
import { CHAT_TYPING_SLOT_PX } from "./ChatTypingSlot.svelte";
import { StagedRowHeights } from "./stagedRowHeights.svelte";

interface ChatTailEdge<Row> {
  readonly provenEnd: boolean;
  readonly openingPending: boolean;
  readonly loadedRows: ReadonlyArray<Row>;
}

export interface ChatTailOptions<Row> {
  readonly controller: () => ChatTailEdge<Row> | undefined;
  readonly invocations: () => ReadonlyArray<AppInvocationRow>;
  readonly rowOf: (row: Row) => ChatNeighbour;
  readonly agentMessageId: (row: Row) => string | null | undefined;
}

export interface ChatTailState {
  readonly invocationHeights: AppInvocationRowHeights;
  readonly stagedHeights: StagedRowHeights;
  readonly invocations: ReadonlyArray<AppInvocationRow>;
  readonly latest: ChatNeighbour;
  readonly latestAgentMessageId: string | null;
  readonly stagedShown: boolean;
  readonly typingShown: boolean;
  readonly invocationsHeight: number;
  readonly stagedHeight: number;
}

export class ChatTail<Row> implements ChatTailState {
  readonly invocationHeights = new AppInvocationRowHeights();
  readonly stagedHeights = new StagedRowHeights();
  readonly #invocations: () => ReadonlyArray<AppInvocationRow>;
  readonly #atEnd: boolean;
  readonly #typingShown: boolean;
  readonly #invocationsHeight: number;
  readonly #stagedHeight: number;
  readonly #latest: ChatNeighbour;
  readonly #latestAgentMessageId: string | null;

  constructor({ controller, invocations, rowOf, agentMessageId }: ChatTailOptions<Row>) {
    this.#invocations = invocations;
    this.#atEnd = $derived.by(() => {
      const edge = controller();

      return edge?.provenEnd === true && !edge.openingPending;
    });
    this.#typingShown = $derived.by(
      () => this.#atEnd && (controller()?.loadedRows.length ?? 0) > 0,
    );
    this.#invocationsHeight = $derived.by(() =>
      this.#typingShown ? this.invocationHeights.total(invocations()) : 0,
    );
    this.#stagedHeight = $derived.by(() => (this.#atEnd ? this.stagedHeights.total : 0));
    this.#latest = $derived.by(() =>
      pipe(
        Array.last(controller()?.loadedRows ?? []),
        Option.map((row) => rowOf(row)),
        Option.getOrUndefined,
      ),
    );
    this.#latestAgentMessageId = $derived.by(() =>
      pipe(
        Array.reverse(controller()?.loadedRows ?? []),
        Array.findFirst((row) => Option.fromNullable(agentMessageId(row))),
        Option.getOrNull,
      ),
    );
  }

  get invocations() {
    return this.#invocations();
  }

  get latest() {
    return this.#latest;
  }

  get latestAgentMessageId() {
    return this.#latestAgentMessageId;
  }

  get stagedShown() {
    return this.#atEnd;
  }

  get typingShown() {
    return this.#typingShown;
  }

  get invocationsHeight() {
    return this.#invocationsHeight;
  }

  get stagedHeight() {
    return this.#stagedHeight;
  }

  get slot() {
    return CHAT_TYPING_SLOT_PX + this.#invocationsHeight + this.#stagedHeight;
  }

  estimate = (key: string) => this.stagedHeights.handoff(key);
}
