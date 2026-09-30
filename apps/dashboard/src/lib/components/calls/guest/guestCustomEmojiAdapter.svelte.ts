import type { CallChatCustomEmoji } from "@reintersect/effect/schema";
import type {
  CustomEmojiAdapter,
  CustomEmojiRecord,
  CustomEmojiSource,
} from "@reintersect/tiptap-svelte";
import { m } from "@reintersect/copy/messages";
import { setCustomEmojiAdapter, setRichContentInteractive } from "@reintersect/tiptap-svelte";
import { Array } from "effect";
import { buildEmojiSrcset } from "$lib/attachments/imageSources";
import { wrapApollo } from "$lib/utils";

interface LegendMessage {
  readonly customEmoji?: readonly CallChatCustomEmoji[];
}

const toRecord = (entry: CallChatCustomEmoji): CustomEmojiRecord => ({
  id: entry.id,
  name: entry.name,
  aliases: [],
  teamId: null,
  src: wrapApollo(entry.image),
  srcset: buildEmojiSrcset(entry),
  animated: entry.animated,
  colourMap: null,
  meaning: null,
  caption: null,
  addedByMemberId: null,
  createdAt: 0,
  deletedAt: entry.deleted ? 0 : null,
});

export class GuestCustomEmojiAdapter implements CustomEmojiAdapter {
  readonly #messages: () => readonly LegendMessage[];
  readonly #byId = $derived.by(
    () =>
      new Map(
        Array.flatMap(this.#messages(), ({ customEmoji = [] }) => customEmoji).map(
          (entry) => [entry.id, toRecord(entry)] as const,
        ),
      ),
  );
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
  readonly imageResolver = wrapApollo;
  readonly imageSrcsetResolver = buildEmojiSrcset;

  constructor(messages: () => readonly LegendMessage[]) {
    this.#messages = messages;
  }

  byId = (id: string) => this.#byId.get(id);

  byName = (name: string) => this.#byName.get(name);

  sourceOf = (): CustomEmojiSource => ({
    kind: "workspace",
    name: m.common_labels_workspace(),
  });

  manageHref = () => undefined;
}

export const provideGuestRichContent = (messages: () => readonly LegendMessage[]) => {
  setCustomEmojiAdapter(new GuestCustomEmojiAdapter(messages));
  setRichContentInteractive(() => false);
};
