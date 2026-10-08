import type {
  CodingReviewEvent,
  CodingReviewReady,
  CodingReviewUnavailableReason,
} from "@reintersect/effect/codingReview";
import type {
  ReviewFile,
  ReviewPatch,
  ReviewSelection,
  ReviewStatus,
  ReviewTransport,
} from "./types";
import { reviewFilesFromSummaries, reviewTree, treeFileOrder } from "./reviewFiles";
import { ReviewPatches } from "./reviewPatches";

export const REVIEW_STALE_AFTER_MS = 4000;
export const REVIEW_LIVE_REFRESH_SPACING_MS = 1000;
export const REVIEW_LIVE_DROP_LIMIT = 3;

export interface ReviewSessionOptions {
  readonly conversationId: string;
  readonly transport: ReviewTransport;
  readonly now?: () => number;
}

export interface ReviewSnapshot {
  readonly selection: ReviewSelection;
  readonly status: ReviewStatus;
  readonly reason: CodingReviewUnavailableReason | undefined;
  readonly data: CodingReviewReady | undefined;
  readonly files: ReadonlyArray<ReviewFile>;
  readonly refreshing: boolean;
  readonly revision: number;
  readonly patchOf: (file: ReviewFile) => ReviewPatch | undefined;
}

interface LoadOptions {
  readonly quiet?: boolean;
}

const NO_FILES: ReadonlyArray<ReviewFile> = [];

const sameSelection = (left: ReviewSelection, right: ReviewSelection) =>
  left.scope === right.scope &&
  left.commit === right.commit &&
  left.repositoryId === right.repositoryId;

export class ReviewSession {
  readonly #options: ReviewSessionOptions;
  readonly #listeners = new Set<() => void>();
  readonly patches: ReviewPatches;
  #snapshot: ReviewSnapshot = {
    selection: { scope: "branch" },
    status: "idle",
    reason: undefined,
    data: undefined,
    files: NO_FILES,
    refreshing: false,
    revision: 0,
    patchOf: () => undefined,
  };
  #active = false;
  #watchable = false;
  #watchKey: string | undefined;
  #loadedAt = 0;
  #controller: AbortController | undefined;
  #generation = 0;
  #loading = false;
  #changedWhileLoading = false;
  #liveTimer: ReturnType<typeof setTimeout> | undefined;
  #stopWatching: (() => void) | undefined;
  #drops = 0;
  #disposed = false;

  constructor(options: ReviewSessionOptions) {
    this.#options = options;
    this.patches = new ReviewPatches(options.transport, () => this.#update({}));
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  getSnapshot = () => this.#snapshot;

  setActive = (active: boolean) => {
    this.#disposed = false;
    this.#active = active;

    const stale = this.#now() - this.#loadedAt > REVIEW_STALE_AFTER_MS;

    if (active && (this.#snapshot.status === "idle" || stale)) void this.load();
    this.#syncWatch();
  };

  select = (selection: ReviewSelection) => {
    if (sameSelection(selection, this.#snapshot.selection) && this.#snapshot.status !== "failed") {
      return;
    }

    this.#update({ selection });
    void this.load();
  };

  refresh = () => {
    this.patches.retry();
    void this.load();
  };

  wake = () => this.#options.transport.wake(this.#options.conversationId);

  dispose = () => {
    this.#disposed = true;
    this.#controller?.abort();
    this.patches.clear();
    this.#unwatch();
    this.#watchKey = undefined;
  };

  load = async ({ quiet = false }: LoadOptions = {}) => {
    const { selection } = this.#snapshot;
    const shown = this.#shown(selection);

    this.#controller?.abort();
    this.#generation += 1;

    const generation = this.#generation;
    const controller = new AbortController();

    this.#controller = controller;
    this.#loading = true;
    this.#changedWhileLoading = false;
    this.#update({
      refreshing: shown !== undefined && !quiet,
      ...(shown === undefined && { status: "loading" as const }),
    });

    try {
      const response = await this.#options.transport.review(
        {
          conversationId: this.#options.conversationId,
          ...selection,
          known: shown?.storedAt === undefined ? shown?.revision : undefined,
        },
        controller.signal,
      );

      if (generation !== this.#generation) return;

      this.#loadedAt = this.#now();

      if (response._tag === "Unchanged") return;

      if (response._tag === "Unavailable") {
        this.#watchable = false;
        this.#update({ reason: response.reason, status: "unavailable" });
        return;
      }

      this.#apply(response, shown);
    } catch {
      if (generation !== this.#generation || controller.signal.aborted) return;
      if (shown === undefined) this.#update({ status: "failed" });
    } finally {
      if (generation === this.#generation) this.#settle();
    }
  };

  #shown(selection: ReviewSelection) {
    const { data, status } = this.#snapshot;
    const showing =
      data !== undefined &&
      status === "ready" &&
      data.scope === selection.scope &&
      (data.commit ?? undefined) === selection.commit &&
      (selection.repositoryId === undefined || data.repositoryId === selection.repositoryId);

    return showing ? data : undefined;
  }

  #settle() {
    this.#loading = false;
    this.#update({ refreshing: false });
    this.#syncWatch();

    if (!this.#changedWhileLoading) return;

    this.#changedWhileLoading = false;
    this.#refreshSoon();
  }

  #apply(response: CodingReviewReady, shown: CodingReviewReady | undefined) {
    const previous = this.#snapshot.files;
    const files = reviewFilesFromSummaries(
      response.files,
      shown?.repositoryId === response.repositoryId ? previous : NO_FILES,
    );
    const ordered = treeFileOrder(reviewTree(files));
    const unchanged =
      ordered.length === previous.length && ordered.every((file, at) => file === previous[at]);

    this.patches.use(
      {
        conversationId: this.#options.conversationId,
        scope: response.scope,
        commit: response.commit ?? undefined,
        repositoryId: response.repositoryId,
      },
      ordered,
    );
    this.#watchable = response.storedAt === undefined;
    this.#update({
      data: response,
      files: unchanged ? previous : ordered,
      reason: undefined,
      status: "ready",
    });
  }

  #syncWatch() {
    const repositoryId = this.#watchable ? this.#snapshot.data?.repositoryId : undefined;
    const key = this.#active && !this.#disposed ? repositoryId : undefined;

    if (key === this.#watchKey) return;

    this.#watchKey = key;
    this.#unwatch();

    if (key === undefined) return;

    this.#drops = 0;
    this.#stopWatching = this.#options.transport.watch(
      { conversationId: this.#options.conversationId, repositoryId: key },
      { onEvent: this.#onLiveEvent, onDrop: this.#onLiveDrop },
    );
  }

  #unwatch = () => {
    clearTimeout(this.#liveTimer);
    this.#liveTimer = undefined;
    this.#stopWatching?.();
    this.#stopWatching = undefined;
  };

  #onLiveEvent = (event: CodingReviewEvent) => {
    if (event._tag === "Unavailable") {
      this.#unwatch();
      if (event.reason !== "busy") void this.load({ quiet: true });

      return;
    }

    if (event._tag === "Watching") {
      this.#drops = 0;
      this.#refreshSoon();

      return;
    }

    const { scope } = this.#snapshot.selection;

    if (event.git || (scope !== "commit" && scope !== "staged")) this.#refreshSoon();
  };

  #onLiveDrop = () => {
    this.#drops += 1;
    if (this.#drops >= REVIEW_LIVE_DROP_LIMIT) this.#unwatch();
  };

  #refreshSoon() {
    if (this.#stopWatching === undefined) return;

    if (this.#loading) {
      this.#changedWhileLoading = true;

      return;
    }

    if (this.#liveTimer !== undefined) return;

    this.#liveTimer = setTimeout(
      () => {
        this.#liveTimer = undefined;
        void this.load({ quiet: true });
      },
      Math.max(0, this.#loadedAt + REVIEW_LIVE_REFRESH_SPACING_MS - this.#now()),
    );
  }

  #update(patch: Partial<ReviewSnapshot>) {
    if (this.#disposed) return;

    this.#snapshot = {
      ...this.#snapshot,
      ...patch,
      revision: this.#snapshot.revision + 1,
      patchOf: (file) => this.patches.get(file),
    };
    for (const listener of this.#listeners) listener();
  }

  #now() {
    return this.#options.now?.() ?? Date.now();
  }
}
