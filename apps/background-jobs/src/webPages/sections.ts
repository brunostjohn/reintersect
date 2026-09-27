import type { WebPageSection } from "#webPages/types";
import { Array, Option, pipe } from "effect";
import { utf8ByteLength, utf8Prefix } from "#assets/textCap";

export const WEB_PAGE_SECTION_MAX_BYTES = 4 * 1024;
export const WEB_PAGE_SECTIONS_MAX = 400;

const LABEL_MAX_CHARS = 60;
const PARAGRAPH_BREAK = /\n\s*\n/u;
const PARAGRAPH_SEPARATOR = "\n\n";
const WHITESPACE_RUN = /\s+/gu;
const PAGE_MARKER_LINE = /^\[page \d+\]$/u;

const encoder = new TextEncoder();

const splitOversized = (paragraph: string) =>
  Array.unfold(paragraph, (rest) => {
    if (rest.length === 0) return Option.none();

    const head = utf8Prefix(encoder.encode(rest), WEB_PAGE_SECTION_MAX_BYTES);
    const breakAt = Math.max(head.lastIndexOf("\n"), head.lastIndexOf(" "));
    const cut = head.length === rest.length || breakAt <= head.length / 2 ? head.length : breakAt;

    return Option.some([rest.slice(0, cut).trim(), rest.slice(cut).trimStart()] as const);
  });

const groupParagraphs = (paragraphs: ReadonlyArray<string>) =>
  Array.reduce(paragraphs, Array.empty<string>(), (sections, paragraph) =>
    Option.match(Array.last(sections), {
      onNone: () => [paragraph],
      onSome: (current) => {
        const joined = `${current}${PARAGRAPH_SEPARATOR}${paragraph}`;

        return utf8ByteLength(joined) <= WEB_PAGE_SECTION_MAX_BYTES
          ? Array.append(Array.dropRight(sections, 1), joined)
          : Array.append(sections, paragraph);
      },
    }),
  );

const sectionLabel = (text: string, index: number) =>
  pipe(
    text.split("\n"),
    Array.map((line) => line.replace(WHITESPACE_RUN, " ").trim()),
    Array.findFirst((line) => line.length > 0 && !PAGE_MARKER_LINE.test(line)),
    Option.map((line) => line.slice(0, LABEL_MAX_CHARS).trim()),
    Option.getOrElse(() => `Part ${index + 1}`),
  );

export const webPageSections = (text: string): ReadonlyArray<WebPageSection> =>
  pipe(
    text.replaceAll("\r\n", "\n").split(PARAGRAPH_BREAK),
    Array.map((paragraph) => paragraph.trim()),
    Array.filter((paragraph) => paragraph.length > 0),
    Array.flatMap((paragraph) =>
      utf8ByteLength(paragraph) <= WEB_PAGE_SECTION_MAX_BYTES
        ? [paragraph]
        : Array.filter(splitOversized(paragraph), (chunk) => chunk.length > 0),
    ),
    groupParagraphs,
    Array.take(WEB_PAGE_SECTIONS_MAX),
    Array.map((sectionText, index) => ({
      index,
      label: sectionLabel(sectionText, index),
      text: sectionText,
      charCount: sectionText.length,
    })),
  );

export const sectionMarker = (section: Pick<WebPageSection, "index" | "label">) =>
  `[section ${section.index + 1}: ${section.label}]`;

export const sectionsText = (sections: ReadonlyArray<WebPageSection>) =>
  pipe(
    sections,
    Array.map((section) => `${sectionMarker(section)}\n${section.text}`),
    Array.join(PARAGRAPH_SEPARATOR),
  );
