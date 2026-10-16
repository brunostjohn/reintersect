import type { DocumentNodeOccurrence } from "./types";
import { ReintersectEmojiNameSchema } from "@reintersect/api";
import {
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiUnsafeLinkError,
} from "@reintersect/api/errors";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { isRecord } from "./documentTraversal";
import { invalidDocument, reintersectApiErrorFields } from "./errors";
import { isSafeLink } from "./linkSafety";

const attributesOf = (occurrence: DocumentNodeOccurrence) =>
  Effect.succeed(occurrence.node.attrs).pipe(
    Effect.filterOrFail(isRecord, () =>
      invalidDocument({ path: [...occurrence.path, "attrs"], reason: "invalid-attributes" }),
    ),
  );

const inspectLink = (mark: unknown, path: ReadonlyArray<string | number>) =>
  Effect.gen(function* () {
    if (!isRecord(mark) || mark.type !== "link") return;

    const attributes = isRecord(mark.attrs) ? mark.attrs : undefined;
    const href = attributes?.href;

    if (typeof href !== "string" || href.trim().length === 0) {
      return yield* invalidDocument({
        path: [...path, "attrs", "href"],
        reason: "invalid-attributes",
      });
    }
    if (!isSafeLink(href)) {
      return yield* new ReintersectApiUnsafeLinkError({
        ...reintersectApiErrorFields("The link is unsafe.", [...path, "attrs", "href"]),
        href,
      });
    }
  });

export const inspectNodeLinks = ({ node, path }: DocumentNodeOccurrence) =>
  Effect.forEach(
    pipe(
      Array.isArray(node.marks) ? node.marks : [],
      Array.map((mark, index) => [mark, index] as const),
    ),
    ([mark, index]) => inspectLink(mark, [...path, "marks", index]),
    { discard: true },
  );

export const inspectEmoji = Effect.fn("reintersectApi.document.inspectEmoji")(function* (
  occurrence: DocumentNodeOccurrence,
) {
  const attributes = yield* attributesOf(occurrence);
  const name = Option.getOrElse(
    Schema.decodeUnknownOption(Schema.String)(attributes.name),
    () => "",
  );

  yield* Schema.decodeUnknown(ReintersectEmojiNameSchema)(attributes.name).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(
        new ReintersectApiInvalidEmojiNameError({
          ...reintersectApiErrorFields("The emoji name is invalid.", [
            ...occurrence.path,
            "attrs",
            "name",
          ]),
          name,
        }),
      ),
    ),
  );
});
