import type { StoryJsonValue } from "@reintersect/tiptap/isomorphic/story/attrs";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { Array } from "effect";

export const messageSource = (kind: string, ref: string) => ({ kind, ref, quote: null });

export const provenance = (...sources: ReadonlyArray<StoryJsonValue>) => ({
  type: "provenance",
  attrs: { sources },
});

export const cited = (blockId: string, ...messageIds: ReadonlyArray<string>) =>
  paragraph(
    blockId,
    text(
      "Cited",
      provenance(...Array.map(messageIds, (ref) => messageSource("chat_message", ref))),
    ),
  );
