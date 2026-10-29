import type { StoryComposeHoldOptions } from "./storyComposeHold.svelte";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { goto } from "$app/navigation";
import { resolve } from "$app/paths";
import { useZeroMutation } from "$lib/components/zero";
import { StoryComposeHold } from "./storyComposeHold.svelte";

interface StoryComposePageOptions extends StoryComposeHoldOptions {
  readonly storyId: string;
}

export class StoryComposePage {
  readonly #storyId: string;
  readonly #hold: StoryComposeHold;
  readonly #state = $derived.by(() => {
    const { view } = this.#hold;

    return view === null ? undefined : { view, retry: this.#retry, dismiss: this.#dismiss };
  });
  readonly #retryCompose = useZeroMutation(() => ({
    errorMessage: m.stories_thread_retry_failed(),
    mutator: mutators.stories.retryCompose,
  }));
  readonly #dismissStory = useZeroMutation(() => ({
    errorMessage: m.stories_dismiss_failed(),
    mutator: mutators.stories.dismiss,
    onSuccess: () => goto(resolve("/(app)/stories")),
  }));

  constructor({ storyId, story, projection }: StoryComposePageOptions) {
    this.#storyId = storyId;
    this.#hold = new StoryComposeHold({ story, projection });
  }

  get state() {
    return this.#state;
  }

  readonly #retry = () => {
    void this.#retryCompose.mutate({ storyId: this.#storyId });
  };

  readonly #dismiss = () => {
    void this.#dismissStory.mutate({ storyId: this.#storyId });
  };
}
