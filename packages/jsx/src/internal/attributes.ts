import type { ErrorPath } from "#internal/types";
import { Array, Effect, Match, ParseResult, pipe, Schema } from "effect";
import { errorFields, ReintersectDocumentInvalidAttributesError } from "#internal/errors";
import { valueType } from "#internal/validation";

type AttributeReason = ReintersectDocumentInvalidAttributesError["reason"];

interface DecodeAttributeOptions<Value, Encoded> {
  readonly attribute: string;
  readonly element: string;
  readonly path: ErrorPath;
  readonly refinement?: AttributeReason;
  readonly schema: Schema.Schema<Value, Encoded>;
  readonly value: unknown;
}

const issueReason = (issue: ParseResult.ArrayFormatterIssue, refinement: AttributeReason) =>
  Match.value(issue._tag).pipe(
    Match.when("Missing", (): AttributeReason => "missing"),
    Match.when("Unexpected", (): AttributeReason => "unknown"),
    Match.when("Refinement", () => refinement),
    Match.orElse((): AttributeReason => "wrong-type"),
  );

export const decodeAttribute = <Value, Encoded>({
  attribute,
  element,
  path,
  refinement = "out-of-range",
  schema,
  value,
}: DecodeAttributeOptions<Value, Encoded>) =>
  Schema.decodeUnknown(schema, { onExcessProperty: "error" })(value).pipe(
    Effect.mapError((error) => {
      const [issue] = ParseResult.ArrayFormatter.formatErrorSync(error);
      const issuePath = pipe(
        issue.path,
        Array.map((key) => (typeof key === "symbol" ? String(key) : key)),
      );
      return new ReintersectDocumentInvalidAttributesError({
        ...errorFields(`${element} ${attribute} is invalid: ${issue.message}`, [
          ...path,
          "properties",
          attribute,
          ...issuePath,
        ]),
        attribute,
        element,
        reason: value === undefined ? "missing" : issueReason(issue, refinement),
        receivedType: valueType(value),
      });
    }),
  );
