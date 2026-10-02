import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { AgentEventRow } from "$lib/components/agents/model";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Option } from "effect";
import { untrack } from "svelte";

const EMPTY_ROWS: readonly AgentEventRow[] = [];

interface PendingUserRowsInputs {
  messages: () => readonly AgentUIMessage[];
  rootedIds: () => ReadonlySet<string>;
  latestSortPath: () => string | undefined;
}

const sameRows = (left: readonly AgentEventRow[], right: readonly AgentEventRow[]) =>
  left.length === right.length && left.every((row, index) => row === right[index]);

export class PendingUserRows {
  readonly #inputs: PendingUserRowsInputs;
  readonly #rowsByMessageId = new Map<string, AgentEventRow>();
  #rows = $state.raw(EMPTY_ROWS);

  constructor(inputs: PendingUserRowsInputs) {
    this.#inputs = inputs;

    $effect.pre(() => {
      const messages = inputs.messages();
      const rooted = inputs.rootedIds();

      untrack(() => this.#publish(messages, rooted));
    });
  }

  get rows() {
    return this.#rows;
  }

  #publish(messages: readonly AgentUIMessage[], rooted: ReadonlySet<string>) {
    const pendingIds = new Set(Array.map(messages, ({ id }) => id));

    for (const messageId of [...this.#rowsByMessageId.keys()]) {
      if (!pendingIds.has(messageId)) this.#rowsByMessageId.delete(messageId);
    }

    const rows = Array.filterMap(messages, (message) =>
      rooted.has(message.id) ? Option.none() : Option.some(this.#rowFor(message)),
    );

    if (!sameRows(rows, this.#rows)) this.#rows = rows.length === 0 ? EMPTY_ROWS : rows;
  }

  #rowFor(message: AgentUIMessage) {
    const cached = this.#rowsByMessageId.get(message.id);

    if (cached?.localMessage === message) return cached;

    const sortPath = cached?.sortPath ?? this.#nextSortPath();
    const row: AgentEventRow = { id: sortPath, sortPath, localMessage: message };

    this.#rowsByMessageId.set(message.id, row);

    return row;
  }

  #nextSortPath() {
    const fresh = createUlid(Date.now());
    const latest = this.#inputs.latestSortPath();

    return latest === undefined || fresh > latest ? fresh : `${latest}~${fresh}`;
  }
}
