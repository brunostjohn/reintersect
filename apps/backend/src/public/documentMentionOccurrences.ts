import type { DocumentNodeOccurrence, MentionOccurrence } from "./types";
import { ReintersectCircleSlugSchema } from "@reintersect/api";
import { Effect, Schema } from "effect";
import { isRecord } from "./documentTraversal";
import { invalidDocument } from "./errors";

const attributesOf = (occurrence: DocumentNodeOccurrence) =>
  Effect.succeed(occurrence.node.attrs).pipe(
    Effect.filterOrFail(isRecord, () =>
      invalidDocument([...occurrence.path, "attrs"], "invalid-attributes"),
    ),
  );

const hasOwn = (attributes: Readonly<Record<string, unknown>>, key: "id" | "slug") =>
  Object.hasOwn(attributes, key);

const mentionType = (
  attributes: Readonly<Record<string, unknown>>,
  path: DocumentNodeOccurrence["path"],
) =>
  Effect.succeed(attributes.itemType).pipe(
    Effect.filterOrFail(
      (value): value is "circle" | "conversation" | "person" | "post" =>
        value === "circle" || value === "conversation" || value === "person" || value === "post",
      () => invalidDocument([...path, "attrs", "itemType"], "invalid-attributes"),
    ),
    Effect.map((value) => (value === "post" ? "conversation" : value)),
  );

export const inspectMentionOccurrence = Effect.fn(
  "reintersectApi.document.inspectMentionOccurrence",
)(function* (occurrence: DocumentNodeOccurrence) {
  const attributes = yield* attributesOf(occurrence);
  const type = yield* mentionType(attributes, occurrence.path);
  const hasId = hasOwn(attributes, "id");
  const hasSlug = hasOwn(attributes, "slug");

  yield* Effect.if(hasId !== hasSlug, {
    onFalse: () =>
      Effect.fail(invalidDocument([...occurrence.path, "attrs"], "invalid-attributes")),
    onTrue: () => Effect.void,
  });

  if (hasSlug) {
    yield* Effect.if(type === "circle", {
      onFalse: () =>
        Effect.fail(invalidDocument([...occurrence.path, "attrs", "slug"], "invalid-attributes")),
      onTrue: () => Effect.void,
    });

    const slug = yield* Schema.decodeUnknown(ReintersectCircleSlugSchema)(attributes.slug).pipe(
      Effect.catchTag("ParseError", () =>
        Effect.fail(invalidDocument([...occurrence.path, "attrs", "slug"], "invalid-attributes")),
      ),
    );

    return {
      path: occurrence.path,
      reference: "slug",
      slug,
      type: "circle",
    } satisfies MentionOccurrence;
  }

  const id = yield* Effect.succeed(attributes.id).pipe(
    Effect.filterOrFail(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
      () => invalidDocument([...occurrence.path, "attrs", "id"], "invalid-attributes"),
    ),
  );

  return { id, path: occurrence.path, reference: "id", type } satisfies MentionOccurrence;
});
