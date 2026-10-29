import type { StoryDocumentReadiness } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
import type { StoryShareGate } from "./types";
import { untrack } from "svelte";

const STORY_SHARE_READY_KEY = "story-share";

export interface StoryShareHoldOptions {
  readonly readiness: StoryDocumentReadiness | undefined;
  readonly gate: () => StoryShareGate;
}

export class StoryShareHold {
  #missed = $state(false);
  readonly #visible: boolean;

  constructor({ readiness, gate }: StoryShareHoldOptions) {
    const done =
      readiness === undefined || untrack(() => gate().known)
        ? () => undefined
        : readiness.register(STORY_SHARE_READY_KEY);

    this.#visible = $derived(!this.#missed && gate().known && gate().shareable);

    $effect(() => {
      if (gate().known) done();
    });
    $effect(() => {
      if ((readiness?.revealed ?? true) && !gate().known) this.#missed = true;
    });
    $effect(() => done);
  }

  get visible() {
    return this.#visible;
  }
}
