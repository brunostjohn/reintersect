import type { TranslatorConfig, TranslatorConfigFactory } from "node-html-markdown";
import { Option, String } from "effect";

const TAG_OPEN = /</gu;

const ESCAPED_TAG_OPEN = "\\<";

const LINK_HREF_ESCAPED = /[()_*<]/gu;

const LINK_TEXT_NEWLINES = /(?:\r?\n)+/gu;

const DATA_URI = /^data:/iu;

export const STORY_TEXT_ESCAPES = [[TAG_OPEN, ESCAPED_TAG_OPEN]] as const;

const escapeTagOpen = (text: string) => text.replace(TAG_OPEN, ESCAPED_TAG_OPEN);

const percentEncoded = (character: string) =>
  `%${character.charCodeAt(0).toString(16).toUpperCase()}`;

const presentAttribute = (value: string | null | undefined) =>
  Option.filter(Option.fromNullable(value), String.isNonEmpty);

const titlePart = (title: string | null | undefined) =>
  Option.match(presentAttribute(title), {
    onNone: () => "",
    onSome: (present) => ` "${escapeTagOpen(present)}"`,
  });

const storyLinkTranslator: TranslatorConfigFactory = ({ node, visitor }) =>
  Option.match(presentAttribute(node.getAttribute("href")), {
    onNone: () => ({}),
    onSome: (href): TranslatorConfig => ({
      postprocess: ({ content }) => content.replace(LINK_TEXT_NEWLINES, " "),
      childTranslators: visitor.instance.aTagTranslators,
      prefix: "[",
      postfix: `](${href.replace(LINK_HREF_ESCAPED, percentEncoded)}${titlePart(node.getAttribute("title"))})`,
    }),
  });

const storyImageTranslator: TranslatorConfigFactory = ({ node }) =>
  Option.match(
    Option.filter(presentAttribute(node.getAttribute("src")), (src) => !DATA_URI.test(src)),
    {
      onNone: () => ({ ignore: true }),
      onSome: (src) => ({
        content: `![${escapeTagOpen(node.getAttribute("alt") ?? "")}](${src}${titlePart(node.getAttribute("title"))})`,
        recurse: false,
      }),
    },
  );

export const storyTextTranslators = { a: storyLinkTranslator, img: storyImageTranslator };
