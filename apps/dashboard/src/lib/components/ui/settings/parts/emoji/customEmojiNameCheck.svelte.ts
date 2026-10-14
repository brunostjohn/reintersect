import { CUSTOM_EMOJI_NAME_PATTERN } from "@reintersect/effect/schema";
import { isStandardEmojiShortcode } from "@reintersect/tiptap/isomorphic/emoji";
import { queries } from "@reintersect/zero";
import { untrack } from "svelte";
import { useZeroQuery } from "$lib/components/zero";
import { normalizeCustomEmojiName } from "./customEmojiName";

interface CustomEmojiNameCheckOptions {
  readonly draft: string | undefined;
  readonly ownerId?: string;
}

const checkableName = (draft: string | undefined) => {
  if (draft === undefined) return undefined;

  const name = normalizeCustomEmojiName(draft);

  if (!CUSTOM_EMOJI_NAME_PATTERN.test(name) || isStandardEmojiShortcode(name)) return undefined;

  return name;
};

class CustomEmojiNameCheck {
  readonly #options: () => CustomEmojiNameCheckOptions;
  readonly #holderQuery;

  #queued = $state<(() => void) | undefined>();

  readonly #name = $derived.by(() => checkableName(this.#options().draft));
  readonly #holder = $derived.by(() =>
    this.#holderQuery.stale ? undefined : this.#holderQuery.current,
  );
  readonly #settled = $derived.by(
    () =>
      !this.#holderQuery.stale &&
      (this.#holderQuery.current !== undefined ||
        this.#holderQuery.complete ||
        this.#holderQuery.error !== undefined),
  );

  constructor(options: () => CustomEmojiNameCheckOptions) {
    this.#options = options;
    this.#holderQuery = useZeroQuery(
      () =>
        this.#name === undefined ? undefined : queries.customEmoji.byName({ name: this.#name }),
      { ttl: "none" },
    );

    $effect(() => {
      const queued = this.#queued;

      if (queued === undefined || this.pending) return;

      this.#queued = undefined;
      untrack(queued);
    });
  }

  get pending() {
    return this.#name !== undefined && !this.#settled;
  }

  whenSettled = (run: () => void) => {
    if (this.pending) {
      this.#queued = run;
      return;
    }

    run();
  };

  isTaken = (candidate: string) =>
    candidate === this.#name &&
    this.#holder !== undefined &&
    this.#holder.id !== this.#options().ownerId;
}

export const useCustomEmojiNameCheck = (options: () => CustomEmojiNameCheckOptions) =>
  new CustomEmojiNameCheck(options);
