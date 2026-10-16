import type { ReintersectAppJsonSchemaComplexity } from "./types";
import { Array, Either, Option, Predicate, Record } from "effect";

const ARRAY_INDEX = /^(?:0|[1-9][0-9]*)$/u;

const pointerSegment = (segment: string) =>
  Option.map(Option.liftThrowable(decodeURIComponent)(segment), (decoded) =>
    decoded.replaceAll("~1", "/").replaceAll("~0", "~"),
  );

const childAt = (node: unknown, segment: string) =>
  Option.flatMap(pointerSegment(segment), (key) => {
    if (Array.isArray(node)) {
      return ARRAY_INDEX.test(key) ? Array.get(node, Number(key)) : Option.none();
    }

    return Predicate.isRecord(node) ? Record.get(node, key) : Option.none();
  });

export const jsonSchemaReferenceTarget = (
  root: unknown,
  reference: string,
): Either.Either<Option.Option<unknown>, ReintersectAppJsonSchemaComplexity> => {
  if (reference === "#") return Either.right(Option.some(root));
  if (!reference.startsWith("#/")) return Either.left("unsupported-reference");

  return Either.right(
    Array.reduce(reference.slice(2).split("/"), Option.some(root), (node, segment) =>
      Option.flatMap(node, (parent) => childAt(parent, segment)),
    ),
  );
};
