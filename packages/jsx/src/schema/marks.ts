import { Array, pipe, Schema } from "effect";
import { LinkAttrsSchema } from "./attrs";

const KNOWN_MARK_TYPES = ["bold", "code", "italic", "link", "strike", "underline"];

export const UnknownAttrsSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

/** Every stored text mark: the known formatting marks, links, and marks added later. */
export const ReintersectDocumentMarkSchema = Schema.Union(
  Schema.Struct({ type: Schema.Literal("bold", "code", "italic", "strike", "underline") }),
  Schema.Struct({ attrs: LinkAttrsSchema, type: Schema.Literal("link") }),
  Schema.Struct({
    attrs: Schema.optional(UnknownAttrsSchema),
    type: Schema.String.pipe(
      Schema.filter((type) => !pipe(KNOWN_MARK_TYPES, Array.contains(type)), {
        message: () => "Known marks must match their own shape",
      }),
    ),
  }),
);
