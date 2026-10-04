import type { InlineScope } from "@reintersect/chat-import/tiptap";
import type { DiscordConvertContext } from "#types";

export type InlineStyle = "bold" | "italic" | "underline" | "strike" | "spoiler";

export type InlineNode =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "code"; readonly text: string }
  | {
      readonly type: "styled";
      readonly style: InlineStyle;
      readonly children: ReadonlyArray<InlineNode>;
    }
  | { readonly type: "link"; readonly href: string; readonly children: ReadonlyArray<InlineNode> }
  | { readonly type: "url"; readonly href: string }
  | { readonly type: "user"; readonly id: string }
  | { readonly type: "role"; readonly id: string }
  | { readonly type: "channel"; readonly id: string }
  | { readonly type: "emoji"; readonly name: string; readonly id: string }
  | { readonly type: "timestamp"; readonly ms: number; readonly style: string }
  | { readonly type: "command"; readonly name: string };

export interface ListLine {
  readonly ordered: boolean;
  readonly indent: number;
  readonly content: ReadonlyArray<InlineNode>;
}

export type BlockNode =
  | { readonly type: "paragraph"; readonly content: ReadonlyArray<InlineNode> }
  | {
      readonly type: "heading";
      readonly level: 1 | 2 | 3;
      readonly content: ReadonlyArray<InlineNode>;
    }
  | { readonly type: "codeBlock"; readonly language: string | null; readonly text: string }
  | { readonly type: "quote"; readonly blocks: ReadonlyArray<BlockNode> }
  | { readonly type: "list"; readonly items: ReadonlyArray<ListLine> };

export interface RenderScope extends InlineScope {
  readonly context: DiscordConvertContext;
  readonly mentionLabels: ReadonlyMap<string, string>;
}
