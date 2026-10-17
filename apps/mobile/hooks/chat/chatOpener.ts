import type { ChatViews } from "./chatViews";
import type {
  ChatLandingSource,
  ChatLandingTarget,
  ChatPivot,
  ChatWindowConfig,
  UnreadRange,
} from "./types";
import { Array, Option } from "effect";
import { ChatGeneration } from "./chatGeneration";
import { isSeedUsable, OPEN_TIMEOUT_MS, seedArgs } from "./chatPages";
import { findFirstUnreadKey, unreadPrecedesRows } from "./chatUnread";

export type LandingIntent =
  | { kind: "end" }
  | { kind: "unread" }
  | { kind: "key"; key: string; source: ChatLandingSource };

type PendingOpen<TRow, TCursor> =
  | { kind: "seed"; viewId: string; latest: boolean }
  | { kind: "lookup"; viewId: string; key: string; source: ChatLandingSource }
  | { kind: "generation"; generation: ChatGeneration<TRow, TCursor>; intent: LandingIntent };

type PendingOf<TRow, TCursor, TKind extends PendingOpen<TRow, TCursor>["kind"]> = Extract<
  PendingOpen<TRow, TCursor>,
  { kind: TKind }
>;

export interface ChatOpenerHost<TRow, TCursor> {
  views: ChatViews<TRow, TCursor>;
  now: () => number;
  nextId: () => number;
  config: () => ChatWindowConfig<TRow, TCursor>;
  unreadRange: () => UnreadRange | null | undefined;
  current: () => ChatGeneration<TRow, TCursor> | null;
  hasKey: (key: string) => boolean;
  install: (generation: ChatGeneration<TRow, TCursor>, intent: LandingIntent) => void;
  land: (target: ChatLandingTarget) => void;
  missing: (key: string) => void;
  schedule: () => void;
}

export class ChatOpener<TRow, TCursor> {
  readonly #host: ChatOpenerHost<TRow, TCursor>;
  #pending: PendingOpen<TRow, TCursor> | null = null;
  #since = 0;
  #cold = false;

  constructor(host: ChatOpenerHost<TRow, TCursor>) {
    this.#host = host;
  }

  get pending() {
    return this.#pending !== null;
  }

  get failed() {
    const pending = this.#pending;
    const { views } = this.#host;
    if (pending?.kind === "generation") return pending.generation.failed;
    if (pending?.kind === "lookup") return views.single(pending.viewId)?.resultType === "error";
    if (pending?.kind !== "seed") return false;

    const seed = views.page(pending.viewId);
    return seed?.resultType === "error" && seed.rows.length === 0;
  }

  open(openAt: string | null) {
    if (openAt !== null) {
      this.lookup(openAt, "open");
      return;
    }

    Option.match(this.#anchorCursor(), {
      onNone: () => this.seed(false),
      onSome: (cursor) => this.reseed({ kind: "cursor", cursor }, { kind: "unread" }),
    });
  }

  seed(latest: boolean) {
    const { views, nextId, config } = this.#host;
    this.#closePending();
    const viewId = `s${nextId()}`;
    this.#setPending({ kind: "seed", viewId, latest });
    views.openPage(viewId, seedArgs(config().pageSize));
  }

  lookup(key: string, source: ChatLandingSource) {
    const { views, nextId } = this.#host;
    this.#closePending();
    const viewId = `l${nextId()}`;
    this.#setPending({ kind: "lookup", viewId, key, source });
    views.openSingle(viewId, key);
  }

  reseed(pivot: ChatPivot<TCursor>, intent: LandingIntent) {
    this.#closePending();
    this.#setPending({ kind: "generation", generation: this.#generation(pivot), intent });
    this.#host.schedule();
  }

  advance() {
    const pending = this.#pending;
    if (pending?.kind === "seed") this.#advanceSeed(pending);
    if (pending?.kind === "lookup") this.#advanceLookup(pending);
    if (pending?.kind === "generation") this.#advanceGeneration(pending);
    if (this.#pending !== null && this.#pending !== pending) this.advance();
  }

  unreadCursor(rows: readonly TRow[], startProven: boolean) {
    const range = this.#host.unreadRange();
    const { unread } = this.#host.config();
    if (unread === undefined) return Option.none<TCursor>();
    if (!unreadPrecedesRows({ rows, range, positionOf: unread.positionOf, startProven })) {
      return Option.none<TCursor>();
    }

    return this.#anchorCursor();
  }

  close() {
    this.#closePending();
  }

  #holdsUnread(rows: readonly TRow[]) {
    const { unread, keyOf } = this.#host.config();
    const range = this.#host.unreadRange();
    if (unread === undefined || range === null || range === undefined) return true;

    return findFirstUnreadKey({ ...unread, rows, range, keyOf }) !== null;
  }

  #anchorCursor() {
    const range = this.#host.unreadRange();
    const cursorAt = this.#host.config().unread?.cursorAt;
    if (range === null || range === undefined || cursorAt === undefined) {
      return Option.none<TCursor>();
    }

    return Option.some(cursorAt(range.after));
  }

  #advanceSeed(pending: PendingOf<TRow, TCursor, "seed">) {
    const { views, now, config, unreadRange, install } = this.#host;
    const seed = views.page(pending.viewId);
    if (seed === undefined) return;
    if (seed.rows.length === 0 && seed.resultType === "unknown") this.#cold = true;
    if (!isSeedUsable(seed)) return;

    const waitsForRange =
      this.#cold &&
      !pending.latest &&
      unreadRange() === undefined &&
      now() - this.#since < OPEN_TIMEOUT_MS;
    if (waitsForRange) return;

    const { pageSize } = config();
    this.#pending = null;
    const startProven = seed.resultType === "complete" && seed.rows.length < pageSize;
    const unreadCursor = pending.latest
      ? Option.none<TCursor>()
      : this.unreadCursor(Array.reverse(seed.rows), startProven);
    if (Option.isSome(unreadCursor)) {
      views.close(pending.viewId);
      this.reseed({ kind: "cursor", cursor: unreadCursor.value }, { kind: "unread" });
      return;
    }

    install(
      this.#generation({ kind: "head", viewId: pending.viewId }),
      pending.latest ? { kind: "end" } : { kind: "unread" },
    );
  }

  #advanceLookup(pending: PendingOf<TRow, TCursor, "lookup">) {
    const { views, now, config, current, hasKey, land, missing, schedule } = this.#host;
    const lookup = views.single(pending.viewId);
    if (lookup === undefined) return;

    const { row } = lookup;
    if (row === undefined) {
      const timedOut = now() - this.#since >= OPEN_TIMEOUT_MS;
      if (lookup.resultType !== "complete" && !timedOut) return;

      this.#closePending();
      if (lookup.resultType === "complete") missing(pending.key);
      if (current() === null) this.seed(false);
      schedule();
      return;
    }

    const key = config().keyOf(row);
    if (hasKey(key)) {
      this.#closePending();
      land({ kind: "key", key, source: pending.source });
      return;
    }

    this.#pending = null;
    this.#setPending({
      kind: "generation",
      generation: this.#generation({
        kind: "row",
        key: pending.key,
        cursor: config().cursorOf(row),
        viewId: pending.viewId,
      }),
      intent: { kind: "key", key, source: pending.source },
    });
    schedule();
  }

  #advanceGeneration(pending: PendingOf<TRow, TCursor, "generation">) {
    const holdsLanding =
      pending.intent.kind === "unread"
        ? (rows: readonly TRow[]) => this.#holdsUnread(rows)
        : undefined;
    if (!pending.generation.usable({ now: this.#host.now(), holdsLanding })) return;

    this.#pending = null;
    this.#host.install(pending.generation, pending.intent);
  }

  #generation(pivot: ChatPivot<TCursor>) {
    const { views, nextId, config } = this.#host;

    return new ChatGeneration({
      id: nextId(),
      pivot,
      views,
      limit: config().pageSize,
      keyOf: (row) => config().keyOf(row),
      cursorOf: (row) => config().cursorOf(row),
    });
  }

  #setPending(pending: PendingOpen<TRow, TCursor>) {
    this.#pending = pending;
    this.#since = this.#host.now();
    this.#cold = false;
  }

  #closePending() {
    const pending = this.#pending;
    this.#pending = null;
    if (pending?.kind === "generation") pending.generation.close();
    if (pending?.kind === "seed" || pending?.kind === "lookup") {
      this.#host.views.close(pending.viewId);
    }
  }
}
