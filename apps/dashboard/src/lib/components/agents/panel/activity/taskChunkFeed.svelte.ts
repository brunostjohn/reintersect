import type { TaskChunkFeedOptions, TaskChunkStream, TaskChunkTransportHandle } from "./types.ts";
import { watch } from "runed";
import { untrack } from "svelte";

const NO_CHUNKS: ReadonlyArray<never> = [];

export class TaskChunkFeed<C> {
  readonly #options: TaskChunkFeedOptions<C>;
  #chunks = $state.raw<ReadonlyArray<C>>(NO_CHUNKS);
  #loaded = $state(false);
  #missing = $state(false);
  #failed = $state(false);
  #handle: TaskChunkTransportHandle | undefined;
  #generation = 0;

  constructor(options: TaskChunkFeedOptions<C>) {
    this.#options = options;

    watch(
      () => options.stream()?.key,
      () => untrack(() => this.#open(options.stream())),
    );
    watch(
      () => options.live(),
      (live) => this.#handle?.follow(live),
      { lazy: true },
    );
  }

  get chunks() {
    return this.#chunks;
  }

  get loaded() {
    return this.#loaded;
  }

  get missing() {
    return this.#missing;
  }

  get failed() {
    return this.#failed;
  }

  retry() {
    this.#failed = false;
    this.#handle?.follow(untrack(() => this.#options.live()));
  }

  dispose() {
    this.#close();
  }

  #open(stream: TaskChunkStream<C> | undefined) {
    this.#close();
    this.#chunks = NO_CHUNKS;
    this.#loaded = false;
    this.#missing = false;
    this.#failed = false;

    if (stream === undefined) return;

    const generation = this.#generation;
    const current = () => generation === this.#generation;

    this.#handle = stream.transport({
      onChunks: (chunks) => {
        if (current()) this.#chunks = [...this.#chunks, ...chunks];
      },
      onRead: () => {
        if (current()) this.#loaded = true;
      },
      onMissing: () => {
        if (current()) this.#missing = true;
      },
      onFailed: () => {
        if (current()) this.#failed = true;
      },
    });
    this.#handle.follow(this.#options.live());
  }

  #close() {
    this.#generation += 1;
    this.#handle?.stop();
    this.#handle = undefined;
  }
}
