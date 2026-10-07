import { Array, Option, pipe, Schema, String } from "effect";
import { ELLIPSIS } from "./sentence";

const COMMAND_TEXT_FIELD =
  /"(?:stdout|stderr|output)":"((?:[^"\\]|\\(?:["\\/bfnrt]|u[\dA-Fa-f]{4}))*)(")?/gu;

const decodeJsonString = Schema.decodeUnknownOption(Schema.parseJson(Schema.String));

const fieldText = ([, body = "", closed]: RegExpMatchArray) =>
  Option.map(decodeJsonString(`"${body}"`), (text) =>
    closed === undefined && !text.endsWith(ELLIPSIS) ? `${text}${ELLIPSIS}` : text,
  );

export const storedCommandText = (preview: string) =>
  pipe(
    Array.fromIterable(preview.matchAll(COMMAND_TEXT_FIELD)),
    Array.filterMap(fieldText),
    Array.filter(String.isNonEmpty),
    Array.match({
      onEmpty: Option.none,
      onNonEmpty: (texts) => Option.some(Array.join(texts, "\n")),
    }),
  );
