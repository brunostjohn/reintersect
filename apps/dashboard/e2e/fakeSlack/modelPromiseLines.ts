import { Array, Either, Schema } from "effect";
import { allCaptures, type FakeAnswer, textAfter, withoutRepair } from "./modelText";

const LINES_HEADING = "\nLines:\n";

const LINE_KEY = /^(?<key>[^:\s]+): /gm;

const LineKey = Schema.Struct({ key: Schema.String });

export const promiseLinesAnswer = (rawPrompt: string): FakeAnswer =>
  Either.map(
    Either.fromOption(
      textAfter(withoutRepair(rawPrompt), LINES_HEADING),
      () => 'no "Lines:" heading',
    ),
    (block) => ({
      lines: Array.map(allCaptures(LINE_KEY, LineKey)(block), ({ key }) => ({
        key,
        missing: "",
        clear: true,
      })),
    }),
  );
