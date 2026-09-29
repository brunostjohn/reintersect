import type { JSONContent } from "@tiptap/core";

export interface TextMatch<A> {
  readonly index: number;
  readonly length: number;
  readonly value: A;
}

export type TextSegment<A> =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "match"; readonly value: A };

export type TextNodeTransform = (node: JSONContent, text: string) => ReadonlyArray<JSONContent>;

export interface ShortcodeCustomEmoji {
  readonly id: string;
  readonly name: string;
}
