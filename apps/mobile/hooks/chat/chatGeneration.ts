import type { ChatPageEdge, ChatPageRef, ChatPageRole, ChatPageSpan } from "./chatPageSpans";
import type { ChatViews } from "./chatViews";
import type { ChatVisiblePages } from "./chatWindowBounds";
import type { ChatChainDirection, ChatPageArgs, ChatPivot, ChatVisibleRange } from "./types";
import { Array, Match, Option } from "effect";
import { mergeWindow } from "./chatMerge";
import {
  ascendingRows,
  bridgeEdge,
  chainEdge,
  spansEndProven,
  spansStartProven,
  staleAnchors,
} from "./chatPageSpans";
import { isPageUsable, isSeedUsable, newerArgs, olderArgs } from "./chatPages";
import { isLivePage, keptPages, visiblePages } from "./chatWindowBounds";

export interface ChatGenerationOptions<TRow, TCursor> {
  id: number;
  pivot: ChatPivot<TCursor>;
  views: ChatViews<TRow, TCursor>;
  limit: number;
  keyOf: (row: TRow) => string;
  cursorOf: (row: TRow) => TCursor;
}

interface ChatLayout<TRow> {
  stamp: string;
  spans: readonly ChatPageSpan<TRow>[];
  keys: readonly ReadonlySet<string>[];
  rows: readonly TRow[];
}

interface BoundOptions {
  range: ChatVisibleRange;
  trim: boolean;
}

interface UsableOptions<TRow> {
  readonly now: number;
  readonly holdsLanding?: (rows: readonly TRow[]) => boolean;
}

interface RefOptions<TCursor> {
  role: ChatPageRole;
  id?: string;
  args?: ChatPageArgs<TCursor>;
  key?: string;
  parent?: string | null;
  anchor?: string | null;
}

interface EdgeArgsOptions<TRow> {
  direction: ChatChainDirection;
  row: TRow;
  inclusive: boolean;
}

const ROLE_PREFIX: Record<ChatPageRole, string> = { older: "o", newer: "n", head: "h", pivot: "p" };

export class ChatGeneration<TRow, TCursor> {
  readonly id: number;
  readonly #options: ChatGenerationOptions<TRow, TCursor>;
  readonly #initial: readonly string[];
  #refs: readonly ChatPageRef[];
  #counter = 0;
  #revision = 0;
  #layout: ChatLayout<TRow> | null = null;
  #replacing: ReadonlyMap<string, ChatPageRef> = new Map();

  constructor(options: ChatGenerationOptions<TRow, TCursor>) {
    this.id = options.id;
    this.#options = options;
    this.#refs = this.#openPivot(options.pivot);
    this.#initial = this.#refs.map(({ id }) => id);
  }

  rows() {
    return this.#current().rows;
  }

  get startProven() {
    return spansStartProven({ spans: this.#current().spans, limit: this.#options.limit });
  }

  get endProven() {
    return spansEndProven({ spans: this.#current().spans, limit: this.#options.limit });
  }

  get loadingStart() {
    return !this.startProven && this.#current().spans[0]?.resultType !== "complete";
  }

  get loadingEnd() {
    return !this.endProven && this.#current().spans.at(-1)?.resultType !== "complete";
  }

  get failed() {
    return this.#current().spans.some(
      ({ ref, resultType }) => this.#initial.includes(ref.id) && resultType === "error",
    );
  }

  usable({ now, holdsLanding }: UsableOptions<TRow>) {
    const { views } = this.#options;

    return this.#refs.every(({ id, role }) =>
      Match.value(role).pipe(
        Match.when("head", () => isSeedUsable(views.page(id))),
        Match.when("pivot", () => {
          const single = views.single(id);
          return (
            single !== undefined && (single.row !== undefined || single.resultType !== "unknown")
          );
        }),
        Match.when("newer", () => isPageUsable({ page: views.page(id), now, holdsLanding })),
        Match.orElse(() => isPageUsable({ page: views.page(id), now })),
      ),
    );
  }

  grow(direction: ChatChainDirection) {
    if (direction === "older" ? this.startProven : this.endProven) return false;

    const { spans } = this.#current();
    const { limit } = this.#options;

    return Option.match(chainEdge({ spans, limit, direction }), {
      onNone: () => false,
      onSome: (edge) => {
        this.#chain(edge, direction);
        return true;
      },
    });
  }

  reconcile() {
    const { keyOf } = this.#options;
    const stale = staleAnchors({ spans: this.#current().spans, keyOf });
    this.#dropReplacements(stale);
    for (const edge of stale) this.#reanchor(edge);
    this.#swapReplacements();
    this.#fillBridge();
  }

  bound({ range, trim }: BoundOptions) {
    const located = visiblePages(this.#current().keys, range);
    if (Option.isNone(located)) return;

    const visible = trim ? this.#trim(located.value) : located.value;
    const { views } = this.#options;
    const refs = this.#refs;
    for (const [index, { id, role }] of refs.entries()) {
      const next = refs[index + 1]?.role;
      const edge = role === "newer" && (next === undefined || next === "head");
      if (role === "head" || role === "pivot" || edge || isLivePage(visible, index)) {
        views.revive(id);
      } else {
        views.freeze(id);
      }
    }
  }

  close() {
    const { views } = this.#options;
    for (const { id } of [...this.#refs, ...this.#replacing.values()]) views.close(id);
  }

  #openPivot(pivot: ChatPivot<TCursor>): readonly ChatPageRef[] {
    const { limit } = this.#options;

    return Match.value(pivot).pipe(
      Match.discriminatorsExhaustive("kind")({
        head: ({ viewId }) => [this.#ref({ role: "head", id: viewId })],
        cursor: ({ cursor }) => [
          this.#ref({ role: "older", args: olderArgs({ cursor, limit, inclusive: true }) }),
          this.#ref({ role: "newer", args: newerArgs({ cursor, limit }) }),
        ],
        row: ({ key, cursor, viewId }) => [
          this.#ref({ role: "older", args: olderArgs({ cursor, limit }) }),
          this.#ref({ role: "pivot", id: viewId, key }),
          this.#ref({ role: "newer", args: newerArgs({ cursor, limit }) }),
        ],
      }),
    );
  }

  #ref({ role, id, args, key, parent = null, anchor = null }: RefOptions<TCursor>): ChatPageRef {
    const { views } = this.#options;
    const ref = { id: id ?? this.#nextId(role), role, parent, anchor };
    if (args !== undefined) views.openPage(ref.id, args);
    if (role === "pivot" && id === undefined && key !== undefined) views.openSingle(ref.id, key);

    return ref;
  }

  #chain({ ref: base, row }: ChatPageEdge<TRow>, direction: ChatChainDirection) {
    const added = this.#ref({
      role: direction,
      args: this.#edgeArgs({ direction, row, inclusive: base.role === "head" }),
      parent: base.id,
      anchor: this.#options.keyOf(row),
    });
    this.#setRefs(direction === "older" ? [added, ...this.#refs] : [...this.#refs, added]);
  }

  #fillBridge() {
    const { keyOf, limit } = this.#options;
    const edge = bridgeEdge({ spans: this.#current().spans, limit, keyOf });
    if (Option.isNone(edge)) return;

    const { ref: base, row } = edge.value;
    const added = this.#ref({
      role: "newer",
      args: this.#edgeArgs({ direction: "newer", row, inclusive: false }),
      parent: base.id,
      anchor: keyOf(row),
    });
    this.#setRefs([...this.#refs.slice(0, -1), added, ...this.#refs.slice(-1)]);
    this.#fillBridge();
  }

  #reanchor({ ref, row }: ChatPageEdge<TRow>) {
    const { views, keyOf } = this.#options;
    const anchor = keyOf(row);
    const pending = this.#replacing.get(ref.id);
    if (pending?.anchor === anchor) return;

    if (pending !== undefined) views.close(pending.id);
    const replacement = this.#ref({
      role: ref.role,
      args: this.#edgeArgs({
        direction: ref.role === "older" ? "older" : "newer",
        row,
        inclusive: false,
      }),
      parent: ref.parent,
      anchor,
    });
    this.#replacing = new Map([...this.#replacing, [ref.id, replacement]]);
  }

  #dropReplacements(stale: readonly ChatPageEdge<TRow>[]) {
    const { views } = this.#options;
    const staleIds = new Set(stale.map(({ ref }) => ref.id));
    const [kept, dropped] = Array.partition([...this.#replacing], ([id]) => !staleIds.has(id));
    for (const [, replacement] of dropped) views.close(replacement.id);
    if (dropped.length > 0) this.#replacing = new Map(kept);
  }

  #swapReplacements() {
    const { views } = this.#options;
    const [waiting, ready] = Array.partition([...this.#replacing], ([, replacement]) =>
      isSeedUsable(views.page(replacement.id)),
    );
    if (ready.length === 0) return;

    const swaps = new Map(ready);
    const reparent = (ref: ChatPageRef) => {
      const parent = ref.parent === null ? undefined : swaps.get(ref.parent);
      return parent === undefined ? ref : { ...ref, parent: parent.id };
    };

    for (const [id] of ready) views.close(id);
    this.#replacing = new Map(Array.map(waiting, ([id, ref]) => [id, reparent(ref)] as const));
    this.#setRefs(Array.map(this.#refs, (ref) => reparent(swaps.get(ref.id) ?? ref)));
  }

  #trim(visible: ChatVisiblePages) {
    const { start, end } = keptPages(visible, this.#refs.length);
    if (start === 0 && end === this.#refs.length) return visible;

    const { views } = this.#options;
    for (const { id } of [...this.#refs.slice(0, start), ...this.#refs.slice(end)]) views.close(id);
    this.#setRefs(this.#refs.slice(start, end));

    return { first: visible.first - start, last: visible.last - start };
  }

  #edgeArgs({ direction, row, inclusive }: EdgeArgsOptions<TRow>): ChatPageArgs<TCursor> {
    const { limit, cursorOf } = this.#options;
    const cursor = cursorOf(row);

    return direction === "older"
      ? olderArgs({ cursor, limit, inclusive })
      : newerArgs({ cursor, limit });
  }

  #setRefs(refs: readonly ChatPageRef[]) {
    this.#refs = refs;
    this.#revision += 1;
  }

  #nextId(role: ChatPageRole) {
    this.#counter += 1;
    return `g${this.id}:${ROLE_PREFIX[role]}${this.#counter}`;
  }

  #current() {
    const { views, keyOf } = this.#options;
    const stamp = `${views.revision}:${this.#revision}`;
    if (this.#layout?.stamp === stamp) return this.#layout;

    const spans = this.#refs.map((ref) => this.#span(ref));
    const layout = {
      stamp,
      spans,
      keys: spans.map(({ rows }) => new Set(rows.map(keyOf))),
      rows: mergeWindow({ segments: spans.map(({ rows }) => rows), keyOf }),
    };
    this.#layout = layout;

    return layout;
  }

  #span(ref: ChatPageRef): ChatPageSpan<TRow> {
    const { views } = this.#options;
    if (ref.role === "pivot") {
      const single = views.single(ref.id);
      return {
        ref,
        rows: single?.row === undefined ? [] : [single.row],
        resultType: single?.resultType ?? "unknown",
        frozen: false,
      };
    }

    const page = views.page(ref.id);
    return {
      ref,
      rows: ascendingRows(ref.role, page?.rows ?? []),
      resultType: page?.resultType ?? "unknown",
      frozen: page?.frozen ?? false,
    };
  }
}
