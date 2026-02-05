import { Schema } from "effect";
import { TrimmedNonEmpty } from "$lib/schemas";

const FileSchema = Schema.instanceOf(File).annotations({
  jsonSchema: { type: "string", format: "binary" },
});

const TrimmedNonEmpty = Schema.String.pipe(
  Schema.filter((s) => s.trim().length >= 1, {
    message: () => "Must not be empty or whitespace only",
  }),
);

export const YouFormSchema = Schema.Struct({
  firstName: TrimmedNonEmpty.annotations({
    default: "",
  }),
  lastName: TrimmedNonEmpty.annotations({ default: "" }),
  image: Schema.OptionFromUndefinedOr(FileSchema).annotations({ default: undefined }),
});

export type YouForm = Schema.Schema.Type<typeof YouFormSchema>;
