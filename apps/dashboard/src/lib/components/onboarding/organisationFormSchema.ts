import { Schema } from "effect";

const FileSchema = Schema.instanceOf(File).annotations({
  jsonSchema: { type: "string", format: "binary" },
});

export const OrganisationFormSchema = Schema.Struct({
  name: Schema.String.annotations({
    default: "",
  }).pipe(Schema.minLength(1)),
  logo: Schema.OptionFromUndefinedOr(FileSchema).annotations({ default: undefined }),
});

export type OrganisationForm = Schema.Schema.Type<typeof OrganisationFormSchema>;
