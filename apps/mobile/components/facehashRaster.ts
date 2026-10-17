import type { ImageRef } from "expo-image";
import type { FacehashCapture } from "./facehashRasterJobs";
import { Effect } from "effect";
import { rasterJob, storedRasterKeys } from "./facehashRasterJobs";

const MEMORY_LIMIT = 240;
const IDLE_TIMEOUT_MS = 1500;
const IDLE_FALLBACK_MS = 250;

const NO_CANCEL = () => {};

const onIdle = (run: () => void) => {
  const request = globalThis.requestIdleCallback;

  if (request === undefined) {
    setTimeout(run, IDLE_FALLBACK_MS);
    return;
  }
  request(run, { timeout: IDLE_TIMEOUT_MS });
};

class FacehashRasters {
  readonly #images = new Map<string, ImageRef>();
  readonly #pending = new Map<string, Set<FacehashCapture>>();
  #running = false;
  #warmed = false;

  get = (key: string) => {
    this.#warm();
    return this.#images.get(key);
  };

  capture = (key: string, capture: FacehashCapture) => {
    if (this.#images.has(key)) return NO_CANCEL;

    const captures = this.#pending.get(key) ?? new Set<FacehashCapture>();

    captures.add(capture);
    this.#pending.set(key, captures);
    this.#drain();

    return () => {
      captures.delete(capture);
    };
  };

  #warm = () => {
    if (this.#warmed) return;
    this.#warmed = true;
    onIdle(() => {
      Effect.runFork(
        storedRasterKeys(MEMORY_LIMIT).pipe(
          Effect.tap((keys) =>
            Effect.sync(() => {
              for (const key of keys) {
                if (!this.#pending.has(key)) this.#pending.set(key, new Set());
              }
              this.#drain();
            }),
          ),
          Effect.catchTag("FacehashRasterError", () => Effect.void),
        ),
      );
    });
  };

  #drain = () => {
    if (this.#running || this.#pending.size === 0) return;
    this.#running = true;
    onIdle(this.#runNext);
  };

  #runNext = () => {
    const next = this.#pending.entries().next();

    if (next.done) {
      this.#running = false;
      return;
    }

    const [key, captures] = next.value;

    this.#pending.delete(key);
    if (this.#images.has(key)) {
      this.#running = false;
      this.#drain();
      return;
    }
    Effect.runFork(
      rasterJob(key, captures).pipe(
        Effect.tap((image) => Effect.sync(() => this.#store(key, image))),
        Effect.catchTag("FacehashRasterError", () => Effect.void),
        Effect.ensuring(
          Effect.sync(() => {
            this.#running = false;
            this.#drain();
          }),
        ),
      ),
    );
  };

  #store = (key: string, image: ImageRef) => {
    const oldest = this.#images.keys().next();

    if (this.#images.size >= MEMORY_LIMIT && !oldest.done) this.#images.delete(oldest.value);
    this.#images.set(key, image);
  };
}

export const facehashRasters = new FacehashRasters();
