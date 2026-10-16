import type { McpToolAsk, McpToolsDraftPayload, McpToolsNotice, McpToolView } from "./types";
import { Array, Option, Record } from "effect";
import { approvalPayloadOf, toolsNeedingReview } from "./mcpTools";

export interface McpToolDraftSource {
  readonly tools: ReadonlyArray<McpToolView>;
  readonly snapshotAt: number | null;
  readonly updatedAt: number;
}

interface McpToolEdits {
  readonly allowed: Readonly<Record<string, boolean>>;
  readonly asks: Readonly<Record<string, McpToolAsk>>;
}

const NO_EDITS: McpToolEdits = { allowed: {}, asks: {} };

export class McpToolDraft {
  readonly #source: () => McpToolDraftSource;
  #allowed = $state<Record<string, boolean>>({});
  #asks = $state<Record<string, McpToolAsk>>({});
  #editedAgainst = $state<number | null>(null);
  #savedAt = $state<number | null>(null);
  #notice = $state<McpToolsNotice | null>(null);

  readonly #syncing = $derived.by(
    () => this.#savedAt !== null && this.#savedAt === this.#source().updatedAt,
  );
  readonly #editing = $derived(this.#savedAt === null);
  readonly #edits: McpToolEdits = $derived(
    this.#editing || this.#syncing ? { allowed: this.#allowed, asks: this.#asks } : NO_EDITS,
  );
  readonly #rows = $derived.by(() =>
    Array.map(this.#source().tools, (tool) => ({
      ...tool,
      allowed: Record.get(this.#edits.allowed, tool.name).pipe(
        Option.getOrElse(() => tool.allowed),
      ),
      ask: Record.get(this.#edits.asks, tool.name).pipe(Option.getOrElse(() => tool.ask)),
    })),
  );
  readonly #changed = $derived.by(
    () =>
      this.#editing &&
      Array.some(
        this.#source().tools,
        (tool) =>
          Record.get(this.#allowed, tool.name).pipe(
            Option.exists((allowed) => allowed !== tool.allowed),
          ) || Record.get(this.#asks, tool.name).pipe(Option.exists((ask) => ask !== tool.ask)),
      ),
  );
  readonly #needsReview = $derived.by(
    () => !this.#syncing && Array.isNonEmptyReadonlyArray(toolsNeedingReview(this.#source().tools)),
  );
  readonly #stale = $derived.by(
    () => this.#changed && this.#editedAgainst !== this.#source().snapshotAt,
  );

  constructor(source: () => McpToolDraftSource) {
    this.#source = source;
  }

  get rows() {
    return this.#rows;
  }

  get dirty() {
    return this.#changed;
  }

  get needsReview() {
    return this.#needsReview;
  }

  get pending() {
    return this.#changed || this.#needsReview;
  }

  get notice() {
    return this.#notice ?? (this.#stale ? ("changed" as const) : null);
  }

  get payload(): McpToolsDraftPayload {
    return {
      allowlist: Array.filterMap(this.#rows, (row) =>
        Option.liftPredicate(row.name, () => row.allowed),
      ),
      approvals: Array.filterMap(this.#rows, (row) =>
        approvalPayloadOf({
          tool: row,
          ask: this.#editing ? Record.get(this.#asks, row.name) : Option.none(),
        }),
      ),
    };
  }

  setAllowed(name: string, allowed: boolean) {
    this.#begin();
    this.#allowed = { ...this.#allowed, [name]: allowed };
  }

  setAsk(name: string, ask: McpToolAsk) {
    this.#begin();
    this.#asks = { ...this.#asks, [name]: ask };
  }

  setAll(allowed: boolean) {
    this.#begin();
    this.#allowed = Record.fromEntries(
      Array.map(this.#source().tools, (tool) => [tool.name, allowed] as const),
    );
  }

  discard() {
    this.#allowed = {};
    this.#asks = {};
    this.#editedAgainst = null;
    this.#savedAt = null;
    this.#notice = null;
  }

  flag(notice: McpToolsNotice) {
    this.#notice = notice;
    this.#editedAgainst = this.#source().snapshotAt;
  }

  markSaved() {
    this.#savedAt = this.#source().updatedAt;
    this.#notice = null;
  }

  #begin() {
    if (this.#savedAt !== null && !this.#syncing) {
      this.#allowed = {};
      this.#asks = {};
    }

    this.#savedAt = null;

    if (!this.#changed) this.#editedAgainst = this.#source().snapshotAt;
  }
}
