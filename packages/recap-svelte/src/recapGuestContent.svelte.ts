import type { CallChatCustomEmoji } from "@reintersect/effect/schema/callChatReaction";
import type {
  CustomEmojiAdapter,
  CustomEmojiRecord,
  CustomEmojiSource,
} from "@reintersect/tiptap-svelte/customEmojiAdapter";
import type { RecapImageSource, RecapImages } from "./types";
import { m } from "@reintersect/copy/messages";
import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte/customEmojiAdapter";
import { Array } from "effect";

interface GuestRecapContentOptions {
  readonly legend: readonly CallChatCustomEmoji[];
  readonly images: RecapImages;
}

const toRecord = (entry: CallChatCustomEmoji, images: RecapImages): CustomEmojiRecord => ({
  id: entry.id,
  name: entry.name,
  aliases: [],
  teamId: null,
  src: images.src(entry.image) ?? undefined,
  srcset: images.emojiSrcset(entry),
  animated: entry.animated,
  colourMap: null,
  meaning: null,
  caption: null,
  addedByMemberId: null,
  createdAt: 0,
  deletedAt: entry.deleted ? 0 : null,
});

class GuestRecapEmojiAdapter implements CustomEmojiAdapter {
  readonly #options: () => GuestRecapContentOptions;
  readonly #byId = $derived.by(() => {
    const { legend, images } = this.#options();

    return new Map(Array.map(legend, (entry) => [entry.id, toRecord(entry, images)] as const));
  });
  readonly #byName = $derived.by(() => {
    const [removed, live] = Array.partition(
      this.#byId.values(),
      (record) => record.deletedAt === null,
    );

    return new Map([...removed, ...live].map((record) => [record.name, record] as const));
  });

  readonly loading = false;
  readonly all: readonly CustomEmojiRecord[] = [];
  readonly offered: readonly CustomEmojiRecord[] = [];

  constructor(options: () => GuestRecapContentOptions) {
    this.#options = options;
  }

  imageResolver = (image?: string | null) => this.#options().images.src(image) ?? undefined;

  imageSrcsetResolver = (source: RecapImageSource) => this.#options().images.emojiSrcset(source);

  byId = (id: string) => this.#byId.get(id);

  byName = (name: string) => this.#byName.get(name);

  sourceOf = (): CustomEmojiSource => ({
    kind: "workspace",
    name: m.common_labels_workspace(),
  });

  manageHref = () => undefined;
}

export const provideGuestRecapContent = (options: () => GuestRecapContentOptions) => {
  setCustomEmojiAdapter(new GuestRecapEmojiAdapter(options));
};
