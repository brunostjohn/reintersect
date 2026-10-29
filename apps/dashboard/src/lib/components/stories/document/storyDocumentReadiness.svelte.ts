import { Duration } from "effect";
import { getContext, onDestroy, setContext, untrack } from "svelte";
import { SvelteMap } from "svelte/reactivity";

export const STORY_DOCUMENT_READINESS_CAP = Duration.millis(1500);

const STORY_DOCUMENT_READINESS_KEY = Symbol("story-document-readiness");

interface StoryDocumentReadyOptions {
  readonly key: string;
  readonly ready: () => boolean;
}

export interface StoryDocumentReadinessOptions {
  readonly armed?: boolean;
}

class StoryDocumentReadiness {
  readonly #pending = new SvelteMap<symbol, string>();
  readonly #settled = $derived(this.#pending.size === 0);
  #armed = $state(true);
  #capped = $state(false);
  #revealed = $state(false);
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor({ armed = true }: StoryDocumentReadinessOptions = {}) {
    this.#armed = armed;

    $effect(() => {
      if (this.#armed && (this.#settled || this.#capped)) this.#revealed = true;
    });
    $effect(() => () => clearTimeout(this.#timer));
  }

  get settled() {
    return this.#settled;
  }

  get capped() {
    return this.#capped;
  }

  get revealed() {
    return this.#revealed;
  }

  arm = () => {
    this.#armed = true;
  };

  register = (key: string) => {
    const token = Symbol(key);

    untrack(() => this.#pending.set(token, key));
    this.#timer ??= setTimeout(() => {
      this.#capped = true;
    }, Duration.toMillis(STORY_DOCUMENT_READINESS_CAP));

    return () =>
      untrack(() => {
        this.#pending.delete(token);
      });
  };
}

export type { StoryDocumentReadiness };

export const createStoryDocumentReadiness = (options?: StoryDocumentReadinessOptions) =>
  new StoryDocumentReadiness(options);

export const provideStoryDocumentReadiness = (options?: StoryDocumentReadinessOptions) =>
  setContext(STORY_DOCUMENT_READINESS_KEY, createStoryDocumentReadiness(options));

export const useStoryDocumentReadiness = () =>
  getContext<StoryDocumentReadiness | undefined>(STORY_DOCUMENT_READINESS_KEY);

export const useStoryDocumentReady = ({ key, ready }: StoryDocumentReadyOptions) => {
  const readiness = useStoryDocumentReadiness();
  const done =
    readiness === undefined || untrack(ready) ? () => undefined : readiness.register(key);

  $effect(() => {
    if (ready()) done();
  });
  onDestroy(done);

  return {
    get reserve() {
      return !ready() && (readiness?.revealed ?? true);
    },
  };
};
