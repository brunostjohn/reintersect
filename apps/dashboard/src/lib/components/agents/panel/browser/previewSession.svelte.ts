import type { Attachment } from "svelte/attachments";
import type { PreviewHistory, PreviewVisit } from "./previewHistory";
import { PreviewLocationMessage } from "@reintersect/effect/previewUrls";
import { Option, Schema } from "effect";
import { watch } from "runed";
import {
  canStep,
  currentPath,
  pushPath,
  recordVisit,
  requestPath,
  startHistory,
  stepHistory,
} from "./previewHistory";
import { readPreviewHistory, writePreviewHistory } from "./previewHistoryStorage";

export interface PreviewSessionOptions {
  readonly tabId: () => string;
  readonly previewId: () => string | null;
  readonly requested: () => string;
  readonly frameOrigin: () => string | undefined;
}

interface NextHistoryOptions {
  readonly history: PreviewHistory | undefined;
  readonly previewId: string;
  readonly requested: string;
}

export class PreviewSession {
  readonly #tabId: () => string;
  readonly #frameOrigin: () => string | undefined;
  #history = $state.raw<PreviewHistory>();
  #loads = $state(0);
  #frame: HTMLIFrameElement | undefined;
  #freshFrame = false;

  constructor({ tabId, previewId, requested, frameOrigin }: PreviewSessionOptions) {
    this.#tabId = tabId;
    this.#frameOrigin = frameOrigin;
    this.#open(previewId(), requested());

    watch(
      () => [previewId(), requested()] as const,
      ([nextPreviewId, nextRequested]) => this.#open(nextPreviewId, nextRequested),
    );
  }

  get location() {
    return this.#history === undefined ? undefined : currentPath(this.#history);
  }

  get loads() {
    return this.#loads;
  }

  get canGoBack() {
    return this.#history !== undefined && canStep(this.#history, -1);
  }

  get canGoForward() {
    return this.#history !== undefined && canStep(this.#history, 1);
  }

  trackFrame: Attachment<HTMLIFrameElement> = (frame) => {
    this.#frame = frame;
    this.#freshFrame = true;

    return () => {
      if (this.#frame === frame) this.#frame = undefined;
    };
  };

  receive = (event: MessageEvent) => {
    const origin = this.#frameOrigin();

    if (this.#frame === undefined || event.source !== this.#frame.contentWindow) return;
    if (origin === undefined || event.origin !== origin) return;

    const visit = Schema.decodeUnknownOption(PreviewLocationMessage)(event.data);

    if (Option.isSome(visit)) this.#record(visit.value);
  };

  go = (path: string) => {
    if (this.#history === undefined) return;

    this.#commit(pushPath(this.#history, path));
    this.#loads += 1;
  };

  back = () => this.#step(-1);

  forward = () => this.#step(1);

  reload = () => {
    this.#loads += 1;
  };

  #record(visit: PreviewVisit) {
    const fresh = this.#freshFrame;

    this.#freshFrame = false;

    if (this.#history === undefined) return;

    this.#commit(recordVisit(this.#history, fresh ? { ...visit, navigation: "replace" } : visit));
  }

  #open(previewId: string | null, requested: string) {
    const history = this.#history;

    if (previewId === null) {
      this.#history = undefined;
      return;
    }
    if (history?.previewId === previewId && history.requested === requested) return;

    this.#commit(this.#next({ history, previewId, requested }));
    this.#loads += 1;
  }

  #next({ history, previewId, requested }: NextHistoryOptions) {
    if (history?.previewId === previewId) return requestPath(history, requested);
    if (history !== undefined) return startHistory({ previewId, requested });

    return readPreviewHistory(this.#tabId()).pipe(
      Option.filter((stored) => stored.previewId === previewId && stored.requested === requested),
      Option.getOrElse(() => startHistory({ previewId, requested })),
    );
  }

  #step(delta: number) {
    if (this.#history === undefined || !canStep(this.#history, delta)) return;

    this.#commit(stepHistory(this.#history, delta));
    this.#loads += 1;
  }

  #commit(history: PreviewHistory) {
    this.#history = history;
    writePreviewHistory({ tabId: this.#tabId(), history, savedAt: Date.now() });
  }
}
