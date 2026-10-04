import type { FileDiffLoadedFiles } from "@pierre/diffs";
import type {
  CodingReviewEvent,
  CodingReviewReady,
  CodingReviewUnavailableReason,
} from "@reintersect/effect/codingReview";
import type {
  ReviewFile,
  ReviewSelection,
  ReviewStatus,
  ReviewTransport,
  ReviewWatchRequest,
} from "./types.ts";
import { watch } from "runed";
import { untrack } from "svelte";
import { reviewFilesFromSummaries, reviewTree, treeFileOrder } from "./reviewFiles";
import { ReviewPatches } from "./reviewPatches.svelte";

export const REVIEW_STALE_AFTER_MS = 4000;
export const REVIEW_LIVE_REFRESH_SPACING_MS = 1000;
export const REVIEW_LIVE_DROP_LIMIT = 3;

export interface ReviewSessionOptions {
  readonly conversationId: () => string | undefined;
  readonly active: () => boolean;
  readonly transport: ReviewTransport;
  readonly now?: () => number;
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
  #selection = $state.raw<ReviewSelection>({ scope: "branch" });
  #status = $state<ReviewStatus>("idle");
  #reason = $state<CodingReviewUnavailableReason>();
  #data = $state.raw<CodingReviewReady>();
  #files = $state.raw<ReadonlyArray<ReviewFile>>(NO_FILES);
  #refreshing = $state(false);
  #watchable = $state(false);
  readonly #watchedRepositoryId = $derived(this.#watchable ? this.#data?.repositoryId : undefined);
  #loadedAt = 0;
  #controller: AbortController | undefined;
  readonly #lifecycle = new AbortController();
  #generation = 0;
  #loading = false;
  #changedWhileLoading = false;
  #liveTimer: ReturnType<typeof setTimeout> | undefined;
  #stopWatching: (() => void) | undefined;
  #drops = 0;
  readonly #fileLoads = new Map<string, Promise<FileDiffLoadedFiles>>();
  readonly patches: ReviewPatches;

  constructor(options: ReviewSessionOptions) {
    this.#options = options;
    this.patches = new ReviewPatches(options.transport, this.#lifecycle.signal);

    watch(
      () => options.conversationId(),
      () => untrack(() => this.#reset()),
      { lazy: true },
    );
    watch([() => options.conversationId(), () => options.active()], ([conversationId, active]) => {
      if (conversationId === undefined || !active) return;

      untrack(() => {
        if (this.#status === "idle" || this.#now() - this.#loadedAt > REVIEW_STALE_AFTER_MS) {
          void this.load();
        }
      });
    });
    watch(
      [() => options.conversationId(), () => options.active(), () => this.#watchedRepositoryId],
      ([conversationId, active, repositoryId]) => {
        if (conversationId === undefined || !active || repositoryId === undefined) return undefined;

        return untrack(() => this.#watch({ conversationId, repositoryId }));
      },
    );
  }

  get selection() {
    return this.#selection;
  }

  get status() {
    return this.#status;
  }

  get reason() {
    return this.#reason;
  }

  get data() {
    return this.#data;
  }

  get files() {
    return this.#files;
  }

  get refreshing() {
    return this.#refreshing;
  }

  select = (selection: ReviewSelection) => {
    if (sameSelection(selection, this.#selection) && this.#status !== "failed") return;

    this.#selection = selection;
    void this.load();
  };

  refresh = () => {
    this.patches.retry();
    void this.load();
  };

  dispose = () => {
    this.#controller?.abort();
    this.#lifecycle.abort();
    this.#unwatch();
  };

  loadFile = (file: ReviewFile) => {
    const data = this.#data;
    const conversationId = this.#options.conversationId();

    if (data === undefined || conversationId === undefined) {
      return Promise.reject(new Error("review not loaded"));
    }

    const key = `${file.path}\u001f${file.hash}`;
    const cached = this.#fileLoads.get(key);

    if (cached !== undefined) return cached;

    const pending = this.#options.transport
      .file(
        {
          conversationId,
          scope: data.scope,
          commit: data.commit ?? undefined,
          repositoryId: data.repositoryId,
          path: file.path,
          previousPath: file.previousPath,
        },
        this.#lifecycle.signal,
      )
      .then((response): FileDiffLoadedFiles => {
        if (response._tag !== "Contents" || response.newContents === null) {
          throw new Error("contents unavailable");
        }

        return response.oldContents === null
          ? { oldFile: null, newFile: { name: file.path, contents: response.newContents } }
          : {
              oldFile: { name: file.previousPath ?? file.path, contents: response.oldContents },
              newFile: { name: file.path, contents: response.newContents },
            };
      });

    this.#fileLoads.set(key, pending);
    pending.catch(() => this.#fileLoads.delete(key));

    return pending;
  };

  load = async ({ quiet = false }: LoadOptions = {}) => {
    const conversationId = this.#options.conversationId();

    if (conversationId === undefined) return;

    const selection = this.#selection;
    const shown = this.#shown(selection);

    this.#controller?.abort();
    this.#generation += 1;

    const generation = this.#generation;
    const controller = new AbortController();

    this.#controller = controller;
    this.#loading = true;
    this.#changedWhileLoading = false;
    this.#refreshing = shown !== undefined && !quiet;
    if (shown === undefined) this.#status = "loading";

    try {
      const response = await this.#options.transport.review(
        {
          conversationId,
          ...selection,
          known: shown?.storedAt === undefined ? shown?.revision : undefined,
        },
        controller.signal,
      );

      if (generation !== this.#generation) return;

      this.#loadedAt = this.#now();

      if (response._tag === "Unchanged") return;

      if (response._tag === "Unavailable") {
        this.#reason = response.reason;
        this.#status = "unavailable";
        this.#watchable = false;
        return;
      }

      this.#apply(response, shown);
    } catch {
      if (generation !== this.#generation || controller.signal.aborted) return;
      if (shown === undefined) this.#status = "failed";
    } finally {
      if (generation === this.#generation) this.#settle();
    }
  };

  #shown(selection: ReviewSelection) {
    const data = this.#data;
    const showing =
      data !== undefined &&
      this.#status === "ready" &&
      data.scope === selection.scope &&
      (data.commit ?? undefined) === selection.commit &&
      (selection.repositoryId === undefined || data.repositoryId === selection.repositoryId);

    return showing ? data : undefined;
  }

  #settle() {
    this.#refreshing = false;
    this.#loading = false;

    if (!this.#changedWhileLoading) return;

    this.#changedWhileLoading = false;
    this.#refreshSoon();
  }

  #apply(response: CodingReviewReady, shown: CodingReviewReady | undefined) {
    const conversationId = this.#options.conversationId();
    const files = reviewFilesFromSummaries(
      response.files,
      shown?.repositoryId === response.repositoryId ? this.#files : NO_FILES,
    );
    const kept = new Set(files.map(({ path, hash }) => `${path}\u001f${hash}`));

    for (const key of this.#fileLoads.keys()) if (!kept.has(key)) this.#fileLoads.delete(key);

    const ordered = treeFileOrder(reviewTree(files));

    if (conversationId !== undefined) {
      this.patches.use(
        {
          conversationId,
          scope: response.scope,
          commit: response.commit ?? undefined,
          repositoryId: response.repositoryId,
        },
        ordered,
      );
    }

    if (
      ordered.length !== this.#files.length ||
      ordered.some((file, at) => file !== this.#files[at])
    ) {
      this.#files = ordered;
    }

    this.#data = response;
    this.#reason = undefined;
    this.#status = "ready";
    this.#watchable = response.storedAt === undefined;
  }

  #watch(request: ReviewWatchRequest) {
    this.#unwatch();
    this.#drops = 0;
    this.#stopWatching = this.#options.transport.watch(request, {
      onEvent: this.#onLiveEvent,
      onDrop: this.#onLiveDrop,
    });

    return this.#unwatch;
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

    const { scope } = this.#selection;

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

  #reset() {
    this.#controller?.abort();
    this.#generation += 1;
    this.#selection = { scope: "branch" };
    this.#status = "idle";
    this.#reason = undefined;
    this.#data = undefined;
    this.#files = NO_FILES;
    this.#refreshing = false;
    this.#watchable = false;
    this.#loading = false;
    this.#changedWhileLoading = false;
    this.#loadedAt = 0;
    this.#fileLoads.clear();
    this.patches.clear();
  }

  #now() {
    return this.#options.now?.() ?? Date.now();
  }
}
