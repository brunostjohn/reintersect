import type { FilePreviewKind } from "@reintersect/effect/types/filePreviewKind";
import type { FilePreviewError } from "./errors.ts";
import type { FilePreviewSource, FilePreviewTrigger, PreviewState } from "./types.ts";
import { Effect } from "effect";
import { untrack } from "svelte";
import {
  getFilePreviewAnalytics,
  reportFilePreviewOutcome,
  reportOpenedOnce,
} from "./analytics.ts";
import { failureReason } from "./errors.ts";
import { inViewport } from "./viewport.ts";

export interface PreviewLoaderOptions<T> {
  key: string;
  kind: FilePreviewKind;
  size: () => number;
  maxAutoBytes: number;
  live: () => boolean;
  source: FilePreviewSource;
  peek: () => T | undefined;
  load: () => Effect.Effect<T, FilePreviewError>;
  silent?: boolean;
  openedOnView?: () => boolean;
}

const initialState = <T>(options: PreviewLoaderOptions<T>): PreviewState<T> => {
  const cached = options.peek();
  if (cached !== undefined) return { status: "ready", value: cached, trigger: "auto" };

  const size = options.size();
  if (size > options.maxAutoBytes) return { status: "too-large", size };

  return { status: "idle" };
};

export class PreviewLoader<T> {
  #state = $state.raw<PreviewState<T>>({ status: "idle" });
  #visible = $state(false);
  #requested = $state<FilePreviewTrigger>();
  readonly #options: PreviewLoaderOptions<T>;
  readonly #analytics: ReturnType<typeof getFilePreviewAnalytics>;

  readonly viewport = inViewport((visible) => {
    this.#visible = visible;
  });

  readonly #demand = $derived.by(() => {
    if (!this.#options.live()) return;
    if (this.#requested) return this.#requested;
    if (this.#visible) return "auto" satisfies FilePreviewTrigger;
  });

  constructor(options: PreviewLoaderOptions<T>) {
    this.#options = options;
    this.#analytics = options.silent ? undefined : getFilePreviewAnalytics();
    this.#state = untrack(() => initialState(options));

    $effect(() => {
      const trigger = this.#demand;
      if (!trigger) return;

      return untrack(() => {
        const { status } = this.#state;
        if (status === "ready" || status === "loading") return;
        if (trigger === "auto" && status !== "idle") return;

        return this.#start(trigger);
      });
    });

    $effect(() => {
      if (!(this.#visible && this.#options.live() && this.#options.openedOnView?.())) return;

      untrack(() => this.#reportOpened("auto"));
    });
  }

  get state() {
    return this.#state;
  }

  request(trigger: FilePreviewTrigger) {
    this.#requested = trigger;
  }

  #reportOpened(trigger: FilePreviewTrigger) {
    const { key, kind, source } = this.#options;

    reportOpenedOnce(key, this.#analytics, {
      event: "file_preview_opened",
      properties: { kind, source, trigger },
    });
  }

  #start(trigger: FilePreviewTrigger) {
    const { kind, source } = this.#options;
    const previous = this.#state;
    const run = { settled: false };
    this.#state = { status: "loading", trigger };

    const cancel = Effect.runCallback(
      this.#options.load().pipe(
        Effect.match({
          onSuccess: (value) => {
            run.settled = true;
            this.#state = { status: "ready", value, trigger };
            this.#requested = undefined;
            this.#reportOpened(trigger);
          },
          onFailure: (error) => {
            const reason = failureReason(error);
            run.settled = true;
            this.#state = { status: "failed", reason };
            this.#requested = undefined;
            reportFilePreviewOutcome(this.#analytics, {
              event: "file_preview_failed",
              properties: { kind, source, reason },
            });
          },
        }),
      ),
    );

    return () => {
      cancel();
      if (!run.settled) this.#state = previous;
    };
  }
}
