import type { MemoryCustomEmojiSource, MemoryExtractionSource } from "@reintersect/agent-memory";
import type { JSONContent } from "@tiptap/core";
import type { CustomEmojiRef } from "#emoji/customEmojiLegend";
import { getCustomEmojiAttrs } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect } from "effect";
import { collectShortcodes, resolveCustomEmojiLegend } from "#emoji/customEmojiLegend";

export interface CustomEmojiLegendSourceOptions {
  readonly documents?: ReadonlyArray<JSONContent | null | undefined>;
  readonly organizationId: string;
  readonly refs?: ReadonlyArray<CustomEmojiRef>;
}

export const withCustomEmojiLegend = Effect.fn("memory.customEmojiSource")(function* (
  source: MemoryExtractionSource,
  { documents = [], organizationId, refs = [] }: CustomEmojiLegendSourceOptions,
) {
  const names = collectShortcodes([
    ...Array.map(source.newMessages, ({ text }) => text),
    ...Array.map(source.priorMessages, ({ text }) => text),
    ...Array.flatMap(source.newMessages, (message) =>
      Array.map(message.reactions ?? [], ({ emoji }) => emoji),
    ),
  ]);
  const legend = yield* resolveCustomEmojiLegend({
    orgId: organizationId,
    names,
    refs: [...getCustomEmojiAttrs(...documents), ...refs],
  });

  return Array.match(legend, {
    onEmpty: () => source,
    onNonEmpty: (entries): MemoryExtractionSource => ({
      ...source,
      workspace: {
        ...source.workspace,
        customEmoji: Array.map(
          entries,
          ({ name, meaning }): MemoryCustomEmojiSource => ({ name: `:${name}:`, meaning }),
        ),
      },
    }),
  });
});
