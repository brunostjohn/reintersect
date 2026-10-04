import type { SlackGlyphName } from "./glyphs.ts";
import type {
  SlackContextBlock,
  SlackImageElement,
  SlackInlineElement,
  SlackReferenceWhy,
  SlackRenderContext,
  SlackRichTextBlock,
  SlackRichTextElement,
  SlackRichTextSection,
  SlackSectionBlock,
} from "./types.ts";
import { Option } from "effect";
import { escapeMrkdwn } from "./mrkdwn.ts";

export const richSection = (elements: ReadonlyArray<SlackInlineElement>): SlackRichTextSection => ({
  type: "rich_text_section",
  elements,
});

export const richTextBlock = (
  elements: ReadonlyArray<SlackRichTextElement>,
): SlackRichTextBlock => ({ type: "rich_text", elements });

export interface GlyphLineOptions {
  readonly context: SlackRenderContext;
  readonly glyph: SlackGlyphName;
  readonly text: string;
}

export const glyphLine = ({ context, glyph, text }: GlyphLineOptions): SlackContextBlock => ({
  type: "context",
  elements: [...Option.toArray(context.glyph(glyph)), { type: "mrkdwn", text }],
});

export const mutedLine = (text: string): SlackContextBlock => ({
  type: "context",
  elements: [{ type: "mrkdwn", text }],
});

export const whyLine = (context: SlackRenderContext, why: SlackReferenceWhy | undefined) =>
  Option.map(
    Option.filter(Option.fromNullable(why?.line.trim()), (line) => line.length > 0),
    (line) => glyphLine({ context, glyph: "why", text: escapeMrkdwn(line) }),
  );

export interface ImageElementOptions {
  readonly context: SlackRenderContext;
  readonly url: Option.Option<string>;
  readonly alt: string;
}

export const imageElement = ({ context, url, alt }: ImageElementOptions) =>
  Option.map(
    Option.filter(url, () => !context.safeBlocks),
    (image_url): SlackImageElement => ({ type: "image", image_url, alt_text: alt }),
  );

export const sectionBlock = (
  text: string,
  accessory: Option.Option<SlackImageElement> = Option.none(),
): SlackSectionBlock => ({
  type: "section",
  text: { type: "mrkdwn", text },
  ...Option.match(accessory, { onNone: () => ({}), onSome: (image) => ({ accessory: image }) }),
});

export interface LineFormOptions {
  readonly url: string;
  readonly title: string;
  readonly suffix: string;
}

export const lineFormElements = ({
  url,
  title,
  suffix,
}: LineFormOptions): ReadonlyArray<SlackInlineElement> => [
  { type: "link", url, text: title, style: { bold: true } },
  ...(suffix.length > 0 ? [{ type: "text" as const, text: ` · ${suffix}` }] : []),
];

export const lineForm = (options: LineFormOptions): ReadonlyArray<SlackRichTextElement> => [
  richSection(lineFormElements(options)),
];
