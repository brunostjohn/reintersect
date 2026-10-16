import type { BlockUiValidationOptions } from "./types.ts";
import { Array, Either, type ParseResult, Schema } from "effect";
import { BlockUiEnvelopeSchema } from "./document.ts";
import { type BlockUiIssue, blockUiInvalid, parseIssues } from "./errors.ts";
import { blockUiNodeIssues } from "./issues.ts";
import { blockUiLimitIssues } from "./limits.ts";
import { blockUiRawLimitIssues } from "./rawLimits.ts";
import { blockUiRuleIssues } from "./rules.ts";
import { blockUiStructureIssues } from "./structure.ts";

const decodeEnvelope = Schema.decodeUnknownEither(BlockUiEnvelopeSchema, {
  onExcessProperty: "error",
});

const failOnIssues = (issues: ReadonlyArray<BlockUiIssue>) =>
  Array.match(issues, {
    onEmpty: () => Either.void,
    onNonEmpty: (nonEmpty) => Either.left(blockUiInvalid(nonEmpty)),
  });

const envelopeInvalid = (error: ParseResult.ParseError) =>
  blockUiInvalid(
    Array.match(parseIssues({ reason: "malformed", path: [], error }), {
      onEmpty: () => Array.of({ reason: "malformed" as const, path: [], message: error.message }),
      onNonEmpty: Array.map((issue) =>
        issue.path[0] === "attrs" ? { ...issue, reason: "invalidAttrs" as const } : issue,
      ),
    }),
  );

export const checkBlockUiDocument = (json: unknown, options: BlockUiValidationOptions = {}) =>
  Either.gen(function* () {
    yield* failOnIssues(blockUiRawLimitIssues(json));

    const document = yield* Either.mapLeft(decodeEnvelope(json), envelopeInvalid);

    yield* failOnIssues(blockUiLimitIssues(document));
    yield* failOnIssues(blockUiNodeIssues(document, options));
    yield* failOnIssues(blockUiStructureIssues(document));
    yield* failOnIssues(blockUiRuleIssues(document));

    return document;
  });
