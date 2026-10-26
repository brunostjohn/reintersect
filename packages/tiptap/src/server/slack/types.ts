import type { JSONContent } from "@tiptap/core";
import type { Option } from "effect";
import type { MentionAttrs, TiptapContentType } from "#isomorphic/index.ts";
import type { SlackGlyphName } from "./glyphs.ts";

export interface SlackTextStyle {
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly strike?: boolean;
  readonly code?: boolean;
}

export interface SlackTextElement {
  readonly type: "text";
  readonly text: string;
  readonly style?: SlackTextStyle;
}

export interface SlackLinkElement {
  readonly type: "link";
  readonly url: string;
  readonly text: string;
  readonly style?: SlackTextStyle;
}

export interface SlackEmojiElement {
  readonly type: "emoji";
  readonly name: string;
}

export interface SlackUserElement {
  readonly type: "user";
  readonly user_id: string;
  readonly style?: SlackTextStyle;
}

export interface SlackUsergroupElement {
  readonly type: "usergroup";
  readonly usergroup_id: string;
  readonly style?: SlackTextStyle;
}

export type SlackInlineElement =
  | SlackTextElement
  | SlackLinkElement
  | SlackEmojiElement
  | SlackUserElement
  | SlackUsergroupElement;

export interface SlackRichTextSection {
  readonly type: "rich_text_section";
  readonly elements: ReadonlyArray<SlackInlineElement>;
}

export interface SlackRichTextList {
  readonly type: "rich_text_list";
  readonly style: "bullet" | "ordered";
  readonly indent: number;
  readonly offset?: number;
  readonly elements: ReadonlyArray<SlackRichTextSection>;
}

export interface SlackRichTextQuote {
  readonly type: "rich_text_quote";
  readonly elements: ReadonlyArray<SlackInlineElement>;
}

export interface SlackRichTextPreformatted {
  readonly type: "rich_text_preformatted";
  readonly elements: ReadonlyArray<SlackInlineElement>;
}

export type SlackRichTextElement =
  | SlackRichTextSection
  | SlackRichTextList
  | SlackRichTextQuote
  | SlackRichTextPreformatted;

export interface SlackRichTextBlock {
  readonly type: "rich_text";
  readonly elements: ReadonlyArray<SlackRichTextElement>;
}

export interface SlackMrkdwnText {
  readonly type: "mrkdwn";
  readonly text: string;
}

export interface SlackImageElement {
  readonly type: "image";
  readonly image_url: string;
  readonly alt_text: string;
}

export type SlackContextElement = SlackMrkdwnText | SlackImageElement;

export interface SlackContextBlock {
  readonly type: "context";
  readonly elements: ReadonlyArray<SlackContextElement>;
}

export interface SlackSectionBlock {
  readonly type: "section";
  readonly text: SlackMrkdwnText;
  readonly accessory?: SlackImageElement;
}

export interface SlackImageBlock {
  readonly type: "image";
  readonly image_url: string;
  readonly alt_text: string;
}

export interface SlackDividerBlock {
  readonly type: "divider";
}

export interface SlackRawTextCell {
  readonly type: "raw_text";
  readonly text: string;
}

export type SlackTableCell = SlackRawTextCell | SlackRichTextBlock;

export interface SlackTableColumnSetting {
  readonly align?: "right";
  readonly is_wrapped?: boolean;
}

export interface SlackTableBlock {
  readonly type: "table";
  readonly column_settings: ReadonlyArray<SlackTableColumnSetting>;
  readonly rows: ReadonlyArray<ReadonlyArray<SlackTableCell>>;
}

export type SlackBlock =
  | SlackRichTextBlock
  | SlackContextBlock
  | SlackSectionBlock
  | SlackImageBlock
  | SlackDividerBlock
  | SlackTableBlock;

export interface SlackReferenceWhy {
  readonly line: string;
  readonly quote: string | null;
}

export interface SlackReferenceResource {
  readonly title: string | null;
  readonly description: string | null;
  readonly siteName: string | null;
  readonly imageUrl: string | null;
  readonly settledAt: number | null;
  readonly why?: SlackReferenceWhy;
}

export interface SlackDecisionResource {
  readonly title: string;
  readonly status: "current" | "superseded";
  readonly outcome: string;
  readonly owners: ReadonlyArray<string>;
  readonly decidedAt: number;
}

export interface SlackCallResource {
  readonly title: string | null;
  readonly statusLine: string;
  readonly url: string;
  readonly summaryUrl: string | null;
}

export interface SlackQuoteResource {
  readonly authorName: string;
  readonly url: string;
  readonly conversationTitle: string | null;
  readonly editedSince: boolean;
}

export interface SlackFileResource {
  readonly kind: "image" | "file" | "video";
  readonly name: string;
  readonly mimeType: string;
  readonly size: number;
  readonly url: string;
  readonly posterUrl: string | null;
  readonly durationMs: number | null;
  readonly viewerUrl: string;
}

export interface SlackRenderResources {
  readonly references: Readonly<Record<string, SlackReferenceResource>>;
  readonly decisions: Readonly<Record<string, SlackDecisionResource>>;
  readonly calls: Readonly<Record<string, SlackCallResource>>;
  readonly quotes: Readonly<Record<string, SlackQuoteResource>>;
  readonly files: Readonly<Record<string, SlackFileResource>>;
}

export interface TiptapToSlackOptions {
  readonly type: TiptapContentType;
  readonly content: JSONContent;
  readonly title?: JSONContent;
  readonly viewUrl: string;
  readonly mentionLabel?: (mention: MentionAttrs) => string;
  readonly mentionUser?: (mention: MentionAttrs) => Option.Option<string>;
  readonly resources?: SlackRenderResources;
  readonly glyphBaseUrl?: string;
  readonly safeBlocks?: boolean;
}

export interface SlackRendering {
  readonly text: string;
  readonly blocks: ReadonlyArray<SlackBlock>;
  readonly truncated: boolean;
  readonly unsupportedNodes: ReadonlyArray<string>;
}

export interface SlackRenderContext {
  readonly viewUrl: string;
  readonly mentionLabel: (mention: MentionAttrs) => string;
  readonly mentionUser: (mention: MentionAttrs) => Option.Option<string>;
  readonly resources: SlackRenderResources;
  readonly glyph: (name: SlackGlyphName) => Option.Option<SlackImageElement>;
  readonly safeBlocks: boolean;
}

export interface Rendered<A> {
  readonly items: ReadonlyArray<A>;
  readonly unsupported: ReadonlyArray<string>;
}

export interface SlackCard {
  readonly key: Option.Option<string>;
  readonly blocks: ReadonlyArray<SlackBlock>;
  readonly why: Option.Option<SlackContextBlock>;
  readonly collapsed: ReadonlyArray<SlackRichTextElement>;
  readonly fallback: string;
}
