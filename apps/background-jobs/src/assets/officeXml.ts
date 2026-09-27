import { Array, Match, Option, pipe, Record } from "effect";

const TEXT_RUN = /<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>/gu;

const XML_ENTITY = /&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/gu;

export const MARKUP_TAG = /<[^>]+>/gu;

const NAMED_ENTITIES: Record.ReadonlyRecord<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

export const decodeXmlEntities = (text: string) =>
  text.replace(XML_ENTITY, (entity, body: string) =>
    Match.value(body).pipe(
      Match.when(
        (value) => value.startsWith("#x"),
        (value) => String.fromCodePoint(Number.parseInt(value.slice(2), 16)),
      ),
      Match.when(
        (value) => value.startsWith("#"),
        (value) => String.fromCodePoint(Number.parseInt(value.slice(1), 10)),
      ),
      Match.orElse((value) => Option.getOrElse(Record.get(NAMED_ENTITIES, value), () => entity)),
    ),
  );

export const drawingText = (xml: string) =>
  pipe(
    xml.replaceAll("</a:p>", "\n").split("\n"),
    Array.map((paragraph) =>
      Array.map(Array.fromIterable(paragraph.matchAll(TEXT_RUN)), ([, run]) =>
        decodeXmlEntities(run),
      ).join(""),
    ),
    Array.filter((line) => line.trim().length > 0),
    Array.join("\n"),
  );
