import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import type { FromAdapter } from "#svelte/adapters/reactiveQuery.ts";
import { getContext, setContext } from "svelte";

export interface CustomEmojiRecord {
  readonly id: string;
  readonly name: string;
  readonly aliases: ReadonlyArray<string>;
  readonly teamId: string | null;
  readonly src: string | undefined;
  readonly srcset: string | undefined;
  readonly animated: boolean;
  readonly colourMap: EmojiColourMap | null;
  readonly meaning: string | null;
  readonly caption: string | null;
  readonly addedByMemberId: string | null;
  readonly createdAt: number;
  readonly deletedAt: number | null;
}

export type CustomEmojiSource =
  | {
      readonly kind: "workspace";
      readonly orgId?: string;
      readonly name: string;
      readonly logoSrc?: string;
      readonly logoSrcset?: string;
    }
  | {
      readonly kind: "circle";
      readonly teamId: string;
      readonly name: string;
      readonly emoji: string | null;
    };

export type CustomEmojiPickSurface = "composer" | "reaction" | "status";

export interface CustomEmojiImageSource {
  readonly image: string | null | undefined;
  readonly imageTransformedAt: number | Date | null | undefined;
}

export interface CustomEmojiAdapter {
  readonly loading: boolean;
  readonly all: ReadonlyArray<CustomEmojiRecord>;
  readonly offered: ReadonlyArray<CustomEmojiRecord>;
  byId(id: string): CustomEmojiRecord | undefined;
  byName(name: string): CustomEmojiRecord | undefined;
  sourceOf(record: CustomEmojiRecord): CustomEmojiSource;
  manageHref(record: CustomEmojiRecord): string | undefined;
  readonly imageResolver: (image?: string | null) => string | undefined;
  readonly imageSrcsetResolver?: (source: CustomEmojiImageSource) => string | undefined;
  onPicked?(record: CustomEmojiRecord, surface: CustomEmojiPickSurface): void;
}

export interface CustomEmojiAdderData {
  readonly id: string;
  readonly user: {
    readonly name: string;
    readonly imageUrl: string | undefined;
    readonly imageSrcset: string | undefined;
  } | null;
}

export interface CustomEmojiCircleData {
  readonly name: string;
  readonly emoji: string | null;
}

export interface CustomEmojiDataAdapter {
  readonly useAdder: FromAdapter<CustomEmojiAdderData, { readonly memberId: string } | undefined>;
  readonly useCircle: FromAdapter<CustomEmojiCircleData, { readonly circleId: string } | undefined>;
}

const CUSTOM_EMOJI_DATA_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/custom-emoji-data-adapter",
);

export const setCustomEmojiDataAdapter = (adapter: CustomEmojiDataAdapter) =>
  setContext(CUSTOM_EMOJI_DATA_ADAPTER_KEY, adapter);

export const useCustomEmojiDataAdapter = () =>
  getContext<CustomEmojiDataAdapter | undefined>(CUSTOM_EMOJI_DATA_ADAPTER_KEY);

const CUSTOM_EMOJI_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/custom-emoji-adapter",
);

export const setCustomEmojiAdapter = (adapter: CustomEmojiAdapter) =>
  setContext(CUSTOM_EMOJI_ADAPTER_KEY, adapter);

export const getCustomEmojiAdapter = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(CUSTOM_EMOJI_ADAPTER_KEY) as CustomEmojiAdapter | undefined;

export const useOptionalCustomEmojiAdapter = () =>
  getContext<CustomEmojiAdapter | undefined>(CUSTOM_EMOJI_ADAPTER_KEY);

export const useCustomEmojiAdapter = () => {
  const adapter = useOptionalCustomEmojiAdapter();

  if (!adapter) {
    throw new Error("useCustomEmojiAdapter must be used beneath setCustomEmojiAdapter");
  }

  return adapter;
};
