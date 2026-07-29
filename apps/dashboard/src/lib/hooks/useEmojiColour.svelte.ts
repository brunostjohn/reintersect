import type { ColourMap } from "$lib/../../../scripts/generateEmojiColourMaps";
import { mode } from "mode-watcher";
import { watch } from "runed";

const fetchStore = async () => {
  const { default: emojiMaps } = await import("../../../scripts/emojiMaps.json");

  return emojiMaps;
};

class EmojiColourStore {
  #storeMemo: Record<string, ColourMap> | null = $state(null);
  #storePromise: Promise<Record<string, ColourMap>> | null = $state(null);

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

const UNREACTED_BORDER_ALPHA_MULTIPLIER = 0.75;

// emojiMaps.json was generated for a dark chip: `textStyle` is the palette brightened by
// +0.9, which saturates to #ffffff for most emoji. The chip surface is `bg-muted`, so in
// light mode that lands at ~1.05:1 — invisible. Rather than regenerate the map with a
// second palette, recover the raw hue (borderStyleUnreacted keeps it, just with alpha)
// and darken it until it clears AA against the light chip.
//
// Relative luminance ceiling for 4.5:1 against --muted in light (#f4f4f5, L≈0.898):
// (0.898 + 0.05) / 4.5 - 0.05 ≈ 0.16.
const LIGHT_TEXT_MAX_LUMINANCE = 0.16;
const LIGHT_TEXT_DARKEN_STEP = 0.92;
const LIGHT_TEXT_MAX_STEPS = 32;

const parseRgb = (colour: string) => {
  const match = colour.match(/^#(?<rgb>[0-9a-fA-F]{6})[0-9a-fA-F]{0,2}$/);
  if (!match?.groups) return null;

  const { rgb } = match.groups;
  return [0, 2, 4].map((offset) => Number.parseInt(rgb.slice(offset, offset + 2), 16));
};

const relativeLuminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((channel) => {
    const ratio = channel / 255;
    return ratio <= 0.039_28 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const toHex = (rgb: number[]) =>
  `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;

const darkenForLightChip = (colour: string) => {
  const rgb = parseRgb(colour);
  if (!rgb) return null;

  const darkened = Array.from({ length: LIGHT_TEXT_MAX_STEPS }).reduce<number[]>(
    (current) =>
      relativeLuminance(current) <= LIGHT_TEXT_MAX_LUMINANCE
        ? current
        : current.map((channel) => channel * LIGHT_TEXT_DARKEN_STEP),
    rgb,
  );

  return toHex(darkened);
};

const withAlphaMultiplier = (colour: string, multiplier: number) => {
  const hexColour = colour.match(/^#(?<rgb>[0-9a-fA-F]{6})(?<alpha>[0-9a-fA-F]{2})?$/);

  if (!hexColour?.groups) {
    return colour;
  }

  const alpha = hexColour.groups.alpha ? Number.parseInt(hexColour.groups.alpha, 16) : 255;
  const nextAlpha = Math.round(alpha * multiplier)
    .toString(16)
    .padStart(2, "0");

  return `#${hexColour.groups.rgb}${nextAlpha}`;
};

class LocalEmojiColourStore {
  #globalStore: EmojiColourStore;
  #opts: EmojiColourStoreOptions | null = $state(null);
  #emojiColours: ColourMap | null = $state(null);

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

  // The generated textStyle is only legible on a dark chip; light mode gets a darkened
  // rendering of the same hue so the count keeps its emoji identity and stays readable.
  readonly #textColour = $derived.by(() => {
    const colours = this.#emojiColours;
    if (!colours?.textStyle) return null;
    if (mode.current !== "light") return colours.textStyle;

    return darkenForLightChip(colours.borderStyleUnreacted?.[0] ?? colours.textStyle);
  });

  get textStyle() {
    return this.#textColour ? `color: ${this.#textColour}` : "";
  }

  get borderStyleReacted() {
    return this.#emojiColours?.borderStyleReacted
      ? `background: linear-gradient(to left bottom, ${this.#emojiColours.borderStyleReacted.join(", ")})`
      : "";
  }

  get borderStyleUnreacted() {
    return this.#emojiColours?.borderStyleUnreacted
      ? `background: linear-gradient(to left bottom, ${this.#emojiColours.borderStyleUnreacted
          .map((colour: string) => withAlphaMultiplier(colour, UNREACTED_BORDER_ALPHA_MULTIPLIER))
          .join(", ")})`
      : "";
  }
}

interface EmojiColourStoreOptions {
  emoji: string;
}

export const useEmojiColour = (opts: () => EmojiColourStoreOptions) =>
  new LocalEmojiColourStore(opts, emojiColourStore);
