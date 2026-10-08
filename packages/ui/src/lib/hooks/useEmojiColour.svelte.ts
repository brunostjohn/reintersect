import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import { loadEmojiColourMaps } from "@reintersect/effect/emojiColours/maps";

type EmojiColourMaps = Readonly<Record<string, EmojiColourMap>>;

export const colourMapBackgroundStyle = (map: EmojiColourMap | null | undefined) =>
  map?.backgroundStyle
    ? `background: linear-gradient(to right bottom, ${map.backgroundStyle.join(", ")})`
    : "";

export const colourMapEdgeColour = (map: EmojiColourMap | null | undefined) =>
  map?.borderStyleReacted[0];

class EmojiColourMapStore {
  #maps = $state.raw<EmojiColourMaps | null>(null);
  #loading: Promise<void> | null = null;

  load() {
    this.#loading ??= loadEmojiColourMaps().then((maps) => {
      this.#maps = maps;
    });

    return this.#loading;
  }

  colourOf(emoji: string) {
    return this.#maps?.[emoji];
  }
}

const emojiColourMaps = new EmojiColourMapStore();

interface EmojiColourOptions {
  readonly emoji: string;
}

class EmojiColour {
  readonly #options: () => EmojiColourOptions;

  constructor(options: () => EmojiColourOptions) {
    this.#options = options;

    $effect(() => {
      void emojiColourMaps.load();
    });
  }

  get backgroundStyle() {
    return colourMapBackgroundStyle(emojiColourMaps.colourOf(this.#options().emoji));
  }

  get edgeColour() {
    return colourMapEdgeColour(emojiColourMaps.colourOf(this.#options().emoji));
  }
}

export const useEmojiColour = (options: () => EmojiColourOptions) => new EmojiColour(options);
