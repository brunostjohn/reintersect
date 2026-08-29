import { SvelteMap } from "svelte/reactivity";

const manualOpenByPost = new SvelteMap<string, boolean>();

/** Opens a post's runs box even when someone collapsed it by hand earlier. */
export const openAgentRunsFor = (postId: string) => {
  manualOpenByPost.set(postId, true);
};

interface AgentRunsOpenInputs {
  postId: string;
  autoOpen: boolean;
}

export class AgentRunsOpenState {
  readonly #inputs: () => AgentRunsOpenInputs;

  constructor(inputs: () => AgentRunsOpenInputs) {
    this.#inputs = inputs;
  }

  readonly #open = $derived.by(() => {
    const { postId, autoOpen } = this.#inputs();

    return manualOpenByPost.get(postId) ?? autoOpen;
  });

  get open() {
    return this.#open;
  }

  toggle = (next: boolean) => {
    manualOpenByPost.set(this.#inputs().postId, next);
  };
}

export const useAgentRunsOpenState = (inputs: () => AgentRunsOpenInputs) =>
  new AgentRunsOpenState(inputs);
