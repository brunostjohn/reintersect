import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import { watch } from "runed";

export const colourMapBackgroundStyle = (map: EmojiColourMap | null | undefined) =>
  map?.backgroundStyle
    ? `background: linear-gradient(to right bottom, ${map.backgroundStyle.join(", ")})`
    : "";

export const colourMapEdgeColour = (map: EmojiColourMap | null | undefined) =>
  map?.borderStyleReacted[0];

const fetchStore = async () => {
  const { default: emojiMaps } = await import("../../../scripts/emojiMaps.json");

  return emojiMaps;
};

class EmojiColourStore {
  #storeMemo: Record<string, EmojiColourMap> | null = $state(null);
  #storePromise: Promise<Record<string, EmojiColourMap>> | null = $state(null);

  constructor() {}

  fetchIt() {
    if (this.#storePromise !== null) {
      return this.#storePromise;
    }

    this.#storePromise = fetchStore();

    void this.#storePromise.then((store) => {
      this.#storeMemo = store;
    });
  }

  get isFetched() {
    return this.#storeMemo !== null;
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
  #emojiColours: EmojiColourMap | null = $state(null);

  constructor(opts: () => EmojiColourStoreOptions, globalStore: EmojiColourStore) {
    this.#globalStore = globalStore;

    watch(opts, () => {
      this.#opts = opts();
    });

    void this.#globalStore.fetchIt();

    watch(
      () => this.#globalStore.isFetched,
      () => {
        this.#emojiColours = this.#globalStore.getColour(this.#opts?.emoji || "");
      },
    );
  }

  get backgroundStyle() {
    return colourMapBackgroundStyle(this.#emojiColours);
  }

  get edgeColour() {
    return colourMapEdgeColour(this.#emojiColours);
  }
}

interface EmojiColourStoreOptions {
  emoji: string;
}

export const useEmojiColour = (opts: () => EmojiColourStoreOptions) =>
  new LocalEmojiColourStore(opts, emojiColourStore);
