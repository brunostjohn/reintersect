import { useDiscordImportFlag } from "./useDiscordImportFlag.svelte";
import { useSlackImportFlag } from "./useSlackImportFlag.svelte";

class ChatImportFlag {
  readonly #slack = useSlackImportFlag();
  readonly #discord = useDiscordImportFlag();

  readonly #flagValue = $derived(this.#slack.flagValue || this.#discord.flagValue);
  readonly #flagResolved = $derived(
    this.#flagValue || (this.#slack.flagResolved && this.#discord.flagResolved),
  );

  get flagValue() {
    return this.#flagValue;
  }

  get flagResolved() {
    return this.#flagResolved;
  }
}

export const useChatImportFlag = () => new ChatImportFlag();
