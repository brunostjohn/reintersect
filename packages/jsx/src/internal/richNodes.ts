import type { CompileElementOptions } from "#internal/types";
import { Effect, Match } from "effect";
import { compileCustomEmoji, compileVideo, compileVideoMoment } from "#internal/atoms";
import { errorFields, ReintersectDocumentInvalidElementError } from "#internal/errors";
import { compileQuote } from "#internal/quote";
import { compileReference } from "#internal/reference";
import { compileTable, compileTableCell, compileTableRow } from "#internal/table";

export const compileRichNode = (options: CompileElementOptions) =>
  Match.value(options.element.name).pipe(
    Match.when("customEmoji", () => compileCustomEmoji(options)),
    Match.when("reference", () => compileReference(options)),
    Match.when("videoMoment", () => compileVideoMoment(options)),
    Match.when("video", () => compileVideo(options)),
    Match.when("quote", () => compileQuote(options)),
    Match.when("table", () => compileTable(options)),
    Match.when("tableRow", () => compileTableRow(options)),
    Match.whenOr("tableHeader", "tableCell", () => compileTableCell(options)),
    Match.orElse((name) =>
      Effect.fail(
        new ReintersectDocumentInvalidElementError({
          ...errorFields(`The element "${name}" is not supported.`, options.path),
          element: name,
          reason: "unsupported-element",
          receivedType: "object",
        }),
      ),
    ),
  );
