import type { Editor } from "@tiptap/core";
import type { EmojiPick } from "./types";
import { customReactionKey } from "@reintersect/effect/schema";
import { makeCustomEmojiNode } from "@reintersect/tiptap/isomorphic";
import { Match } from "effect";

export const insertPickedEmoji = (editor: Editor, pick: EmojiPick) =>
  Match.value(pick).pipe(
    Match.discriminatorsExhaustive("kind")({
      standard: ({ emoji }) => editor.chain().focus().insertContent(emoji.skins[0].native).run(),
      custom: ({ item }) =>
        editor
          .chain()
          .focus()
          .insertContent([
            makeCustomEmojiNode({ id: item.id, name: item.name }),
            { type: "text", text: " " },
          ])
          .run(),
    }),
  );

export const reactionKeyForPick = (pick: EmojiPick) =>
  Match.value(pick).pipe(
    Match.discriminatorsExhaustive("kind")({
      standard: ({ emoji }) => emoji.skins[0].native,
      custom: ({ item }) => customReactionKey(item.id),
    }),
  );
