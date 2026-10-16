import { getSchema } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { memoExtension } from "#isomorphic/memoExtension.ts";
import { Mention } from "#isomorphic/mention/index.ts";
import { ReadOnlyEmoji } from "#isomorphic/readOnlyEmoji.ts";
import { BLOCK_UI_NODE_BASES } from "./nodes";

const blockUiStarterKit = () =>
  StarterKit.configure({
    document: false,
    dropcursor: false,
    gapcursor: false,
    undoRedo: false,
    horizontalRule: false,
    listKeymap: false,
    trailingNode: false,
    underline: false,
    heading: { levels: [1, 2, 3] },
  });

export const getBlockUiExtensions = memoExtension(() => [
  blockUiStarterKit(),
  Mention().baseNodeCreate(),
  ReadOnlyEmoji,
  ...BLOCK_UI_NODE_BASES.map((base) => base().baseNodeCreate()),
]);

export const blockUiSchema = memoExtension(() => getSchema(getBlockUiExtensions()));
