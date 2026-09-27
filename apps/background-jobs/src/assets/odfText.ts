import { Array, Effect, Option, pipe } from "effect";
import { unzipSync } from "fflate";
import {
  documentLines,
  documentSections,
  documentText,
  headingMark,
} from "#assets/documentSections";
import { unreadable } from "#assets/officeError";
import { slideDocument } from "#assets/slideDocument";

const CONTENT_ENTRY = "content.xml";

const ODF_HEADING_OPEN = /<text:h\b([^>]*)>/gu;

const ODF_OUTLINE_LEVEL = /text:outline-level="(\d)"/u;

const ODF_BLOCK_END = /<\/text:(?:h|p)>|<text:line-break\s*\/>/gu;

const ODF_TAB = /<text:tab\s*\/>/gu;

const ODF_SPACE = /<text:s\b[^>]*\/>/gu;

const ODF_PAGE = /<draw:page\b[^>]*>([\s\S]*?)<\/draw:page>/gu;

const ODF_NOTES = /<presentation:notes\b[^>]*>([\s\S]*?)<\/presentation:notes>/u;

const decoder = new TextDecoder();

const readContentXml = (bytes: Uint8Array) =>
  Effect.try({
    try: () => unzipSync(bytes, { filter: (file) => file.name === CONTENT_ENTRY }),
    catch: unreadable,
  }).pipe(
    Effect.flatMap((entries) =>
      Option.match(Option.fromNullable(entries[CONTENT_ENTRY]), {
        onNone: () => Effect.fail(unreadable()),
        onSome: (data) => Effect.succeed(decoder.decode(data)),
      }),
    ),
  );

const odfLines = (xml: string) =>
  documentLines(
    xml
      .replace(ODF_HEADING_OPEN, (_, attributes: string) =>
        headingMark(
          Option.getOrElse(
            Option.map(
              Option.fromNullable(ODF_OUTLINE_LEVEL.exec(attributes)),
              ([, level]) => level,
            ),
            () => "1",
          ),
        ),
      )
      .replace(ODF_BLOCK_END, "\n")
      .replace(ODF_TAB, "\t")
      .replace(ODF_SPACE, " "),
  );

const odfPlainText = (xml: string) => Array.map(odfLines(xml), ({ text }) => text).join("\n");

export const odtText = Effect.fn("assets.odtText")(function* (bytes: Uint8Array) {
  const xml = yield* readContentXml(bytes);

  const lines = odfLines(xml);

  return { text: documentText(lines), parts: documentSections(lines) };
});

export const odpText = Effect.fn("assets.odpText")(function* (bytes: Uint8Array) {
  const xml = yield* readContentXml(bytes);

  return slideDocument(
    pipe(
      Array.fromIterable(xml.matchAll(ODF_PAGE)),
      Array.map(([, page], index) => ({
        label: String(index + 1),
        body: odfPlainText(page.replace(ODF_NOTES, "")),
        notes: Option.match(Option.fromNullable(ODF_NOTES.exec(page)), {
          onNone: () => "",
          onSome: ([, notes]) => odfPlainText(notes),
        }),
      })),
    ),
  );
});
