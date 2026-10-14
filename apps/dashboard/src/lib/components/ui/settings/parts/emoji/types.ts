import type { CustomEmojiRecord } from "@reintersect/tiptap-svelte";
import type { CustomEmojiPageRow } from "@reintersect/zero";

export type CustomEmojiScope =
  | { readonly kind: "workspace" }
  | { readonly kind: "circle"; readonly teamId: string; readonly teamName: string };

export type CustomEmojiNameIssue = "format" | "reserved" | "taken";

export type CustomEmojiAliasIssue = CustomEmojiNameIssue | "limit";

export type CustomEmojiUploadIssue = "tooLarge" | "unsupportedType";

export type CustomEmojiAdder = NonNullable<CustomEmojiPageRow["addedByMember"]>["user"];

export interface CustomEmojiStartRow {
  readonly id: string;
  readonly createdAt: number;
}

export interface CustomEmojiAliasActions {
  onStartAddAlias: (record: CustomEmojiRecord) => void;
  onCancelAddAlias: () => void;
  onAddAlias: (record: CustomEmojiRecord, name: string) => void;
  onRemoveAlias: (record: CustomEmojiRecord, name: string) => void;
}
