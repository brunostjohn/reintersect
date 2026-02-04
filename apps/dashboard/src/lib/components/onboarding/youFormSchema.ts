import { Schema } from "effect";

const FileSchema = Schema.instanceOf(File).annotations({
  jsonSchema: { type: "string", format: "binary" },
});

export const YouFormSchema = Schema.Struct({
  firstName: Schema.String.annotations({
    default: "",
  }).pipe(Schema.minLength(1)),
  lastName: Schema.String.annotations({ default: "" }).pipe(Schema.minLength(1)),
  image: Schema.OptionFromUndefinedOr(FileSchema).annotations({ default: undefined }),
});

export type YouForm = Schema.Schema.Type<typeof YouFormSchema>;
