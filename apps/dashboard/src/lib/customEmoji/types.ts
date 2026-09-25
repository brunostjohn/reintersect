import type { QueryResultType } from "@reintersect/database/zero";
import type { CustomEmojiSource } from "@reintersect/tiptap-svelte";
import type { CustomEmojiPickerItem, Emoji } from "@reintersect/ui/emojiPicker";
import type { queries } from "@reintersect/zero";

export type MyCirclesResult = QueryResultType<typeof queries.circles.myCircles>;

export type CustomEmojiRow = QueryResultType<typeof queries.customEmoji.workspace>[number];

export type WorkspaceEmojiSource = Extract<CustomEmojiSource, { kind: "workspace" }>;

export type CircleRole = MyCirclesResult[number]["role"];

export interface CustomEmojiCircle {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly emoji: string | null;
  readonly role: CircleRole;
}

export interface CustomEmojiStoreOptions {
  readonly circles: MyCirclesResult;
}

export type EmojiPick =
  | { readonly kind: "standard"; readonly emoji: Emoji }
  | { readonly kind: "custom"; readonly item: CustomEmojiPickerItem };
