import { watch } from "runed";
import type { ColourMap } from "../../../scripts/generateEmojiColourMaps";

const fetchStore = async () => {
  const { default: emojiMaps } = await import("../../../scripts/emojiMaps.json");

  return emojiMaps;
};

class EmojiColourStore {
  #storeMemo: Record<string, ColourMap> | null = $state(null);
  #storePromise: Promise<Record<string, ColourMap>> | null = $state(null);

  constructor() {}

  fetchIt() {
    if (this.#storePromise) {
      return this.#storePromise;
    }

    this.#storePromise = fetchStore();

    this.#storePromise.then((store) => {
      this.#storeMemo = store;
    });
  }

  get isFetched() {
    return this.#storeMemo !== null;
  }

  get isLoading() {
    return this.#storePromise !== null && !this.isFetched;
  }

  getColour(emoji: string) {
    if (!this.isFetched) {
      return null;
    }

    return this.#storeMemo?.[emoji] || null;
  }
}

const emojiColourStore = new EmojiColourStore();

class LocalEmojiColourStore {
  #globalStore: EmojiColourStore;
  #opts: EmojiColourStoreOptions | null = $state(null);
  #emojiColours: ColourMap | null = $state(null);

  constructor(opts: () => EmojiColourStoreOptions, globalStore: EmojiColourStore) {
    this.#globalStore = globalStore;

    watch(opts, () => {
      this.#opts = opts();
    });

    this.#globalStore.fetchIt();

    watch(
      () => this.#globalStore.isFetched,
      () => {
        this.#emojiColours = this.#globalStore.getColour(this.#opts?.emoji || "");
      }
    );
  }

  get isLoading() {
    return this.#globalStore.isLoading;
  }

  get colours() {
    return this.#emojiColours;
  }

  get backgroundStyle() {
    return this.#emojiColours?.backgroundStyle
      ? `background: linear-gradient(to right bottom, ${this.#emojiColours.backgroundStyle.join(", ")})`
      : "";
  }

  get textStyle() {
    return this.#emojiColours?.textStyle ? `color: ${this.#emojiColours.textStyle}` : "";
  }

  get borderStyleReacted() {
    return this.#emojiColours?.borderStyleReacted
      ? `background: linear-gradient(to left bottom, ${this.#emojiColours.borderStyleReacted.join(", ")})`
      : "";
  }

  get borderStyleUnreacted() {
    return this.#emojiColours?.borderStyleUnreacted
      ? `background: linear-gradient(to left bottom, ${this.#emojiColours.borderStyleUnreacted.join(", ")})`
      : "";
  }
}

interface EmojiColourStoreOptions {
  emoji: string;
}

export const useEmojiColour = (opts: () => EmojiColourStoreOptions) => {
  return new LocalEmojiColourStore(opts, emojiColourStore);
};
