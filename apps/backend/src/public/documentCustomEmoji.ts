import type { ReintersectJsonValue } from "@reintersect/api";
import type { CustomEmojiOccurrence, DocumentNodeOccurrence } from "./types";
import { ReintersectApiInvalidEmojiNameError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { CustomEmojiAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { isRecord, rewriteNodeAttributes } from "./documentTraversal";
import { internalError, invalidDocument, reintersectApiErrorFields } from "./errors";

export const inspectCustomEmoji = Effect.fn("reintersectApi.document.inspectCustomEmoji")(
  function* ({ node, path }: DocumentNodeOccurrence) {
    const { id, name } = yield* Schema.decodeUnknown(CustomEmojiAttrsSchema)(node.attrs).pipe(
      Effect.catchTag("ParseError", () =>
        Effect.fail(invalidDocument({ path: [...path, "attrs"], reason: "invalid-attributes" })),
      ),
    );

    return { id, name, path } satisfies CustomEmojiOccurrence;
  },
);

const unavailableEmoji = ({ name, path }: CustomEmojiOccurrence) =>
  new ReintersectApiInvalidEmojiNameError({
    ...reintersectApiErrorFields("The custom emoji is not available in this workspace.", [
      ...path,
      "attrs",
      "id",
    ]),
    name,
  });

export const resolveCustomEmoji = Effect.fn("reintersectApi.document.resolveCustomEmoji")(
  function* (occurrences: ReadonlyArray<CustomEmojiOccurrence>, workspaceId: string) {
    const db = yield* PrismaService;

    if (!Array.isNonEmptyReadonlyArray(occurrences)) return HashMap.empty<string, string>();

    const stored = yield* db.customEmoji
      .findMany({
        where: {
          id: { in: Array.dedupe(Array.map(occurrences, ({ id }) => id)) },
          organizationId: workspaceId,
          deletedAt: null,
        },
        select: { id: true, name: true },
      })
      .pipe(
        Effect.catchTag("PrismaConnectionError", () =>
          Effect.fail(internalError("Custom emoji could not be resolved.")),
        ),
      );
    const names = HashMap.fromIterable(Array.map(stored, ({ id, name }) => [id, name] as const));

    yield* Effect.forEach(
      occurrences,
      (occurrence) =>
        Effect.if(HashMap.has(names, occurrence.id), {
          onTrue: () => Effect.void,
          onFalse: () => Effect.fail(unavailableEmoji(occurrence)),
        }),
      { discard: true },
    );

    return names;
  },
);

export const enrichDocumentCustomEmoji = (
  value: ReintersectJsonValue,
  names: HashMap.HashMap<string, string>,
) =>
  rewriteNodeAttributes(value, (node) =>
    pipe(
      Option.liftPredicate(node.attrs, isRecord),
      Option.filter(() => node.type === "customEmoji"),
      Option.flatMap(({ id }) => Schema.decodeUnknownOption(Schema.String)(id)),
      Option.flatMap((id) => Option.map(HashMap.get(names, id), (name) => ({ id, name }))),
    ),
  );
