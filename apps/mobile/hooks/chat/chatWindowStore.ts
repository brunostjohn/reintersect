import type { ChatFrameRequest } from "./chatFlushLoop";
import type { ChatGeneration } from "./chatGeneration";
import type { LandingIntent } from "./chatOpener";
import type { ViewportMetrics } from "./chatViewport";
import type {
  ChatLanding,
  ChatLandingTarget,
  ChatListController,
  ChatRowEntry,
  ChatScrollOptions,
  ChatScrollReport,
  ChatViewSource,
  ChatVisibleRange,
  ChatWindowConfig,
  ChatWindowSnapshot,
} from "./types";
import { Option } from "effect";
import { ChatFlushLoop } from "./chatFlushLoop";
import { buildEntries, entriesByKey, sameEntries } from "./chatMerge";
import { ChatOpener } from "./chatOpener";
import { advanceScrollState, initialScrollState, viewportOf } from "./chatScrollState";
import { composeSnapshot, emptySnapshot, sameSnapshot } from "./chatSnapshot";
import { isAtBottom } from "./chatViewport";
import { ChatViews } from "./chatViews";
import { CHAT_WINDOW_TRIM } from "./chatWindowBounds";
import { ChatWindowGrowth } from "./chatWindowGrowth";
import { slidRows } from "./chatWindowSlide";
import { ChatWindowUnread } from "./chatWindowUnread";

interface LandOptions {
  animated: boolean;
  veiled: boolean;
}

export interface ChatWindowStoreOptions<TRow, TCursor> {
  source: ChatViewSource<TRow, TCursor>;
  config: ChatWindowConfig<TRow, TCursor>;
  now?: () => number;
  frame?: ChatFrameRequest;
}

export class ChatWindowStore<TRow, TCursor> {
  readonly #views: ChatViews<TRow, TCursor>;
  readonly #opener: ChatOpener<TRow, TCursor>;
  readonly #unread: ChatWindowUnread<TRow, TCursor>;
  readonly #growth = new ChatWindowGrowth<TRow, TCursor>();
  readonly #listeners = new Set<() => void>();
  readonly #loop: ChatFlushLoop;
  #config: ChatWindowConfig<TRow, TCursor>;
  #started = false;
  #counter = 0;
  #current: ChatGeneration<TRow, TCursor> | null = null;
  #openAt: string | null = null;
  #landing: ChatLanding | null = null;
  #missingKey: string | null = null;
  #visible: ChatVisibleRange | null = null;
  #scroll = initialScrollState(true);
  #rows: readonly TRow[] = [];
  #merged: readonly TRow[] = [];
  #entries: readonly ChatRowEntry<TRow>[] = [];
  #entryMap = new Map<string, ChatRowEntry<TRow>>();
  #shownGeneration = 0;
  #trimming = false;
  #version = 0;
  #snapshot: ChatWindowSnapshot<TRow> = emptySnapshot();

  readonly controller: ChatListController = {
    reportScroll: (report) => this.#reportScroll(report),
    reportLayout: (metrics) => this.#grow(viewportOf(metrics), metrics.version),
    reportVisible: (range) => this.#reportVisible(range),
    landed: (id) => this.#landed(id),
    isPinned: () => this.#scroll.pinned && (this.#current?.endProven ?? false),
  };

  constructor({ source, config, now = Date.now, frame }: ChatWindowStoreOptions<TRow, TCursor>) {
    this.#config = config;
    this.#unread = new ChatWindowUnread(() => this.#config);
    this.#loop = new ChatFlushLoop({
      frame,
      flush: () => {
        if (this.#started) this.#flush();
      },
    });
    this.#views = new ChatViews({ source, now, onChange: () => this.#loop.schedule() });
    this.#opener = new ChatOpener({
      views: this.#views,
      now,
      nextId: () => this.#nextId(),
      config: () => this.#config,
      unreadRange: () => this.#unread.range,
      current: () => this.#current,
      hasKey: (key) => this.#entryMap.has(key),
      install: (generation, intent) => this.#install(generation, intent),
      land: (target) => this.#land(target, { animated: true, veiled: false }),
      missing: (key) => {
        this.#missingKey = key;
      },
      schedule: () => this.#loop.schedule(),
    });
    this.configure(config);
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  getSnapshot = () => this.#snapshot;

  configure(config: ChatWindowConfig<TRow, TCursor>) {
    this.#config = config;
    const revised = this.#unread.revise({
      range: config.unread === undefined ? null : config.unread.range,
      permalinked: this.#openAt !== null,
    });
    if (revised && this.#started) this.#loop.schedule();

    const openAt = config.openAt ?? null;
    if (this.#started && openAt !== null && openAt !== this.#openAt) {
      this.#openAt = openAt;
      this.scrollToKey(openAt);
    }
  }

  start() {
    if (this.#started) return;

    this.#started = true;
    this.#openAt = this.#config.openAt ?? null;
    this.#unread.start(this.#openAt !== null);
    this.#opener.open(this.#openAt);
    this.#flush();
  }

  stop() {
    this.#started = false;
    this.#loop.cancel();
    this.#opener.close();
    this.#views.closeAll();
    this.#current = null;
    this.#landing = null;
    this.#missingKey = null;
    this.#visible = null;
    this.#unread.stop();
    this.#growth.reset();
    this.#scroll = initialScrollState(true);
    this.#rows = [];
    this.#merged = [];
    this.#entries = [];
    this.#entryMap = new Map();
    this.#shownGeneration = 0;
    this.#snapshot = emptySnapshot();
  }

  scrollToKey = (key: string, options?: ChatScrollOptions) => {
    if (!this.#started) return;

    this.#missingKey = null;
    if (this.#entryMap.has(key)) {
      const animated = options?.animated ?? true;
      this.#land(
        { kind: "key", key, source: "scroll" },
        { animated, veiled: !animated && (this.#landing?.veiled ?? false) },
      );
      return;
    }

    this.#opener.lookup(key, "scroll");
    this.#loop.schedule();
  };

  jumpToLatest = () => {
    if (!this.#started) return;

    this.#missingKey = null;
    if (this.#current?.endProven) {
      this.#land({ kind: "end" }, { animated: true, veiled: false });
      return;
    }

    this.#opener.seed(true);
    this.#loop.schedule();
  };

  retry = () => {
    this.#views.retryErrored();
    this.#loop.schedule();
  };

  #flush() {
    this.#opener.advance();
    this.#current?.reconcile();
    this.#refreshRows();
    this.#placeUnread();
    this.#regrow();
    if (this.#current !== null) this.#growth.prefetch(this.#current);
    this.#bound(false);
    this.#refreshRows();
    this.#publish();
    this.#loop.poll(this.#opener.pending);
  }

  #install(generation: ChatGeneration<TRow, TCursor>, intent: LandingIntent) {
    const previous = this.#current;
    this.#current = generation;
    previous?.close();
    this.#visible = null;
    this.#growth.reset();
    this.#refreshRows();
    const target = this.#unread.resolve(intent);
    this.#unread.placed(target);
    this.#landing = {
      id: this.#nextId(),
      generation: generation.id,
      target,
      animated: false,
      veiled: true,
    };
    this.#scroll = initialScrollState(target.kind === "end");
  }

  #refreshRows() {
    const live = this.#current?.rows() ?? [];
    const { keyOf } = this.#config;
    const kept = this.#keepsSlid() ? slidRows({ shown: this.#rows, live, keyOf }) : [];
    const rows = kept.length === 0 ? live : [...kept, ...live];
    const startProven = this.#current?.startProven ?? false;
    const moved = this.#unread.locate({ rows, startProven });
    if (rows === this.#merged && !moved) return;

    this.#merged = rows;
    const entries = buildEntries({
      rows,
      keyOf,
      firstUnreadKey: this.#unread.firstKey,
      previous: this.#entryMap,
    });
    if (sameEntries(entries, this.#entries)) return;

    this.#rows = rows;
    this.#shownGeneration = this.#current?.id ?? 0;
    this.#entries = entries;
    this.#entryMap = entriesByKey(entries);
    this.#version += 1;
  }

  #keepsSlid() {
    return !this.#trimming && this.#current !== null && this.#current.id === this.#shownGeneration;
  }

  #placeUnread() {
    const current = this.#current;
    if (current === null) return;

    const move = this.#unread.next({
      pending: this.#opener.pending,
      userScrolled: this.#scroll.userScrolled,
      cursor: () => this.#opener.unreadCursor(this.#rows, current.startProven),
    });
    if (Option.isNone(move)) return;
    if (move.value.kind === "reseed") {
      this.#opener.reseed({ kind: "cursor", cursor: move.value.cursor }, { kind: "unread" });
      return;
    }

    const veiled = move.value.kind === "follow" && (this.#landing?.veiled ?? false);
    this.#land({ kind: "key", key: move.value.key, source: "unread" }, { animated: false, veiled });
  }

  #regrow() {
    const { metrics, version } = this.#scroll;
    if (metrics !== null) this.#grow(metrics, version);
  }

  #grow(metrics: ViewportMetrics, version: number) {
    const current = this.#current;
    if (current === null || version !== this.#version || this.#landing?.veiled) return;
    if (this.#scroll.userScrolled) {
      this.#growth.grow({ current, metrics, version });
      return;
    }

    if (this.#scroll.pinned) this.#growth.follow({ current, metrics, version });
  }

  #bound(trim: boolean) {
    const visible = this.#visible;
    if (visible === null || this.#landing !== null) return;

    this.#current?.bound({ range: visible, trim });
  }

  #reportVisible(range: ChatVisibleRange) {
    const current = this.#current;
    this.#visible = range;
    if (current === null) return;

    const { keyOf } = this.#config;
    const firstKey = () => {
      const [first] = current.rows();
      return first === undefined ? null : keyOf(first);
    };
    const before = firstKey();
    this.#bound(CHAT_WINDOW_TRIM);
    this.#trimming = firstKey() !== before;
    this.#refreshRows();
    this.#trimming = false;
    this.#publish();
  }

  #reportScroll(report: ChatScrollReport) {
    const current = this.#current;
    if (current === null) return;

    this.#scroll = advanceScrollState({
      state: this.#scroll,
      report,
      endProven: current.endProven,
    });
    this.#signalReachedEnd();
    this.#regrow();
    this.#publish();
  }

  #signalReachedEnd() {
    const veiled = this.#landing?.veiled ?? false;
    const latest = isAtBottom(this.#scroll.metrics) && !veiled ? this.#rows.at(-1) : undefined;
    const key = latest === undefined ? null : this.#config.keyOf(latest);
    if (key === this.#scroll.reachedKey) return;

    this.#scroll = { ...this.#scroll, reachedKey: key };
    if (latest !== undefined) this.#config.onReachedEnd?.(latest);
  }

  #land(target: ChatLandingTarget, { animated, veiled }: LandOptions) {
    const current = this.#current;
    if (current === null) return;

    this.#landing = { id: this.#nextId(), generation: current.id, target, animated, veiled };
    this.#unread.placed(target);
    this.#scroll = { ...this.#scroll, pinned: target.kind === "end" };
    this.#publish();
  }

  #landed(id: number) {
    const landing = this.#landing;
    if (landing?.id !== id) return;

    this.#landing = null;
    this.#signalReachedEnd();
    this.#regrow();
    this.#publish();
    if (landing.target.kind === "key") {
      this.#config.onLanded?.({ key: landing.target.key, source: landing.target.source });
    }
  }

  #publish() {
    const next = composeSnapshot({
      current: this.#current,
      pendingFailed: this.#opener.failed,
      navigating: this.#opener.pending,
      version: this.#version,
      rows: this.#rows,
      entries: this.#entries,
      firstUnreadKey: this.#unread.firstKey,
      missingKey: this.#missingKey,
      landing: this.#landing,
      scroll: this.#scroll,
    });
    if (sameSnapshot(next, this.#snapshot)) return;

    this.#snapshot = next;
    for (const listener of this.#listeners) listener();
  }

  #nextId() {
    this.#counter += 1;
    return this.#counter;
  }
}
