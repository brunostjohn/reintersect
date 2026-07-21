import type { InternalElement } from "@/ast";
import type { ErrorPath, ReintersectDocumentMark } from "@/internal/types";
import { Array, Effect, Option, Order, pipe } from "effect";
import {
  errorFields,
  ReintersectDocumentInvalidAttributesError,
  ReintersectDocumentInvalidStructureError,
} from "@/internal/errors";

const MARK_ORDER = ["bold", "italic", "strike", "underline", "code", "link"] as const;

export const valueType = (value: unknown) => {
  if (value === null) return "null" as const;
  if (Array.isArray(value)) return "array" as const;
  if (value instanceof Uint8Array) return "uint8-array" as const;
  if (value instanceof ArrayBuffer) return "array-buffer" as const;
  if (typeof Blob !== "undefined" && value instanceof Blob) return "blob" as const;
  if (value instanceof Promise) return "promise" as const;
  return typeof value as
    | "bigint"
    | "boolean"
    | "function"
    | "number"
    | "object"
    | "string"
    | "symbol"
    | "undefined";
};

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const readProperties = Effect.fn("@reintersect/jsx/readProperties")(function* (
  element: InternalElement,
  allowed: ReadonlyArray<string>,
  path: ErrorPath,
) {
  const { properties } = element;
  if (!isRecord(properties)) {
    return yield* Effect.fail(
      new ReintersectDocumentInvalidAttributesError({
        ...errorFields(`${element.name} attributes must be an object.`, [...path, "properties"]),
        element: element.name,
        reason: "not-object",
        receivedType: valueType(properties),
      }),
    );
  }

  const unknown = pipe(
    Object.keys(properties),
    Array.findFirst((key) => !pipe(allowed, Array.contains(key))),
  );

  return yield* Option.match(unknown, {
    onNone: () => Effect.succeed(properties),
    onSome: (attribute) =>
      Effect.fail(
        new ReintersectDocumentInvalidAttributesError({
          ...errorFields(`${element.name} does not support the ${attribute} attribute.`, [
            ...path,
            "properties",
            attribute,
          ]),
          attribute,
          element: element.name,
          reason: "unknown",
          receivedType: valueType(properties[attribute]),
        }),
      ),
  });
});

const markOrder = Order.mapInput(Order.number, (mark: ReintersectDocumentMark) => {
  const index = pipe(
    MARK_ORDER,
    Array.findFirstIndex((name) => name === mark.type),
  );
  return Option.getOrElse(index, () => Number.MAX_SAFE_INTEGER);
});

export const sortMarks = (marks: ReadonlyArray<ReintersectDocumentMark>) =>
  pipe(marks, Array.sort(markOrder));

export const sameMarks = (
  left: ReadonlyArray<ReintersectDocumentMark> | undefined,
  right: ReadonlyArray<ReintersectDocumentMark> | undefined,
) => JSON.stringify(left ?? []) === JSON.stringify(right ?? []);

export const structureError = (
  parent: string,
  constraint:
    | "blocks-only"
    | "incompatible-marks"
    | "inline-only"
    | "list-item-leading-paragraph"
    | "list-items-only"
    | "no-children"
    | "requires-child"
    | "text-only",
  path: ErrorPath,
  child?: string,
) =>
  new ReintersectDocumentInvalidStructureError({
    ...errorFields(`${parent} has invalid children.`, path),
    ...(child === undefined ? {} : { child }),
    constraint,
    parent,
  });
