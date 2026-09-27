import { Array, Effect, HashMap, Option, Order, pipe, Record } from "effect";
import { unzipSync } from "fflate";
import { unreadable } from "#assets/officeError";
import { drawingText } from "#assets/officeXml";
import { slideDocument } from "#assets/slideDocument";

const SLIDE_ENTRY = /^ppt\/slides\/slide(\d+)\.xml$/u;

const SLIDE_RELS_ENTRY = /^ppt\/slides\/_rels\/slide(\d+)\.xml\.rels$/u;

const NOTES_ENTRY = /^ppt\/notesSlides\/notesSlide(\d+)\.xml$/u;

const RELATIONSHIP = /<Relationship\b[^>]*>/gu;

const NOTES_RELATIONSHIP_TYPE = 'relationships/notesSlide"';

const NOTES_TARGET = /Target="[^"]*notesSlide(\d+)\.xml"/u;

const SLIDE_FIELD = /<a:fld\b[\s\S]*?<\/a:fld>/gu;

const decoder = new TextDecoder();

const numberedEntries = (entries: Record.ReadonlyRecord<string, Uint8Array>, pattern: RegExp) =>
  pipe(
    Record.toEntries(entries),
    Array.filterMap(([name, data]) =>
      Option.map(Option.fromNullable(pattern.exec(name)), ([, number]) => ({
        number: Number(number),
        xml: decoder.decode(data),
      })),
    ),
  );

const numberedMap = (entries: Record.ReadonlyRecord<string, Uint8Array>, pattern: RegExp) =>
  HashMap.fromIterable(
    Array.map(numberedEntries(entries, pattern), ({ number, xml }) => [number, xml] as const),
  );

const relatedNotesNumber = (relsXml: string) =>
  pipe(
    Array.fromIterable(relsXml.matchAll(RELATIONSHIP)),
    Array.findFirst(([tag]) =>
      pipe(
        Option.liftPredicate(tag, (value: string) => value.includes(NOTES_RELATIONSHIP_TYPE)),
        Option.flatMap((value) => Option.fromNullable(NOTES_TARGET.exec(value))),
        Option.map(([, number]) => Number(number)),
      ),
    ),
  );

export const pptxText = (bytes: Uint8Array) =>
  Effect.try({
    try: () =>
      unzipSync(bytes, {
        filter: ({ name }) =>
          SLIDE_ENTRY.test(name) || SLIDE_RELS_ENTRY.test(name) || NOTES_ENTRY.test(name),
      }),
    catch: unreadable,
  }).pipe(
    Effect.map((entries) => {
      const rels = numberedMap(entries, SLIDE_RELS_ENTRY);
      const notes = numberedMap(entries, NOTES_ENTRY);

      return slideDocument(
        pipe(
          numberedEntries(entries, SLIDE_ENTRY),
          Array.sort(
            Order.mapInput(Order.number, (slide: { readonly number: number }) => slide.number),
          ),
          Array.map((slide) => ({
            label: String(slide.number),
            body: drawingText(slide.xml),
            notes: pipe(
              Option.match(HashMap.get(rels, slide.number), {
                onNone: () => Option.some(slide.number),
                onSome: relatedNotesNumber,
              }),
              Option.flatMap((number) => HashMap.get(notes, number)),
              Option.match({
                onNone: () => "",
                onSome: (xml) => drawingText(xml.replace(SLIDE_FIELD, "")),
              }),
            ),
          })),
        ),
      );
    }),
    Effect.withSpan("assets.pptxText"),
  );
