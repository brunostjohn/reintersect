import type { ChatImportProvider } from "$lib/components/chatImport/types";
import { Array, Option } from "effect";
import { useDiscordImportFlag } from "$lib/components/chatImport/useDiscordImportFlag.svelte";
import { useSlackImportFlag } from "$lib/components/chatImport/useSlackImportFlag.svelte";

const IMPORT_PROVIDERS: ReadonlyArray<ChatImportProvider> = ["slack", "discord"];

class ImportProviders {
  readonly #slack = useSlackImportFlag();
  readonly #discord = useDiscordImportFlag();

  readonly #available = $derived(
    Array.filter(
      IMPORT_PROVIDERS,
      (provider) => (provider === "slack" ? this.#slack : this.#discord).flagValue === true,
    ),
  );
  readonly #only = $derived(
    this.#available.length === 1 ? Array.head(this.#available) : Option.none(),
  );
  readonly #resolved = $derived(
    this.#available.length > 0 || (this.#slack.flagResolved && this.#discord.flagResolved),
  );

  get available() {
    return this.#available;
  }

  get only() {
    return this.#only;
  }

  get enabled() {
    return this.#available.length > 0;
  }

  get resolved() {
    return this.#resolved;
  }

  has(provider: ChatImportProvider) {
    return Array.contains(this.#available, provider);
  }
}

export const useImportProviders = () => new ImportProviders();
