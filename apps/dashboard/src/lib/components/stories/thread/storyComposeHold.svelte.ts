import type { StoryComposeSource, StoryComposeView } from "./types";
import { Duration, Option } from "effect";
import { untrack } from "svelte";
import { storyComposeView } from "./storyCompose";

export const STORY_COMPOSE_SWAP_CAP = Duration.seconds(4);

export interface StoryComposeProjection {
  readonly updatedAt: number;
  readonly retry: () => void;
}

export interface StoryComposeHoldOptions {
  readonly story: () => StoryComposeSource | undefined;
  readonly projection: StoryComposeProjection;
}

interface StoryComposeSwap {
  readonly view: StoryComposeView;
  readonly from: number;
}

export class StoryComposeHold {
  readonly #story: () => StoryComposeSource | undefined;
  readonly #projection: StoryComposeProjection;
  readonly #current = $derived.by(() => {
    const story = this.#story();

    return story === undefined ? undefined : Option.getOrNull(storyComposeView(story));
  });
  #seen = $state.raw<StoryComposeView | null>(null);
  #swap = $state.raw<StoryComposeSwap | null>(null);
  readonly #held = $derived.by(() => {
    const swap = this.#swap;

    return swap !== null && this.#projection.updatedAt <= swap.from ? swap.view : null;
  });
  readonly #view = $derived(this.#current ?? this.#held);

  constructor({ story, projection }: StoryComposeHoldOptions) {
    this.#story = story;
    this.#projection = projection;

    $effect(() => {
      const current = this.#current;

      if (current === undefined) return;
      if (current !== null) {
        this.#seen = current;
        return;
      }

      const seen = untrack(() => this.#seen);

      if (seen === null) return;

      this.#seen = null;
      this.#swap = {
        view: { ...seen, state: "writing" },
        from: untrack(() => projection.updatedAt),
      };
      untrack(projection.retry);
    });

    $effect(() => {
      if (this.#swap === null) return;

      const timer = setTimeout(() => {
        this.#swap = null;
      }, Duration.toMillis(STORY_COMPOSE_SWAP_CAP));

      return () => clearTimeout(timer);
    });
  }

  get view() {
    return this.#view;
  }
}
