import { Array, Option, pipe } from "effect";

type DocumentValue = null | boolean | number | string | ReadonlyArray<DocumentValue> | Document;

interface Document {
  readonly [key: string]: DocumentValue;
}

const asObject = (value: DocumentValue) =>
  typeof value === "object" && value !== null && !globalThis.Array.isArray(value)
    ? Option.some(value as Document)
    : Option.none<Document>();

const findNode = (value: DocumentValue, type: string): Option.Option<Document> =>
  pipe(
    asObject(value),
    Option.flatMap((object) =>
      object.type === type
        ? Option.some(object)
        : pipe(
            Object.values(object),
            Array.map((child) => findNode(child, type)),
            Array.findFirst(Option.isSome),
            Option.flatten,
          ),
    ),
    Option.orElse(() =>
      globalThis.Array.isArray(value)
        ? pipe(
            value,
            Array.map((child) => findNode(child, type)),
            Array.findFirst(Option.isSome),
            Option.flatten,
          )
        : Option.none(),
    ),
  );

export const documentNode = (document: Document, type: string) =>
  findNode(document, type).pipe(Option.getOrThrow);

export const documentNodeStringAttribute = (document: Document, type: string, attribute: string) =>
  pipe(
    documentNode(document, type).attrs,
    Option.fromNullable,
    Option.flatMap(asObject),
    Option.flatMap((attributes) => Option.fromNullable(attributes[attribute])),
    Option.filter((value): value is string => typeof value === "string"),
    Option.getOrThrow,
  );
