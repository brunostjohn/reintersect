import { Schema } from "effect";
import { TrimmedNonEmpty } from "$lib/schemas";

const FileSchema = Schema.instanceOf(File).annotations({
  jsonSchema: { type: "string", format: "binary" },
});

export const OrganisationFormSchema = Schema.Struct({
  name: TrimmedNonEmpty.annotations({ default: "" }),
  logo: Schema.UndefinedOr(FileSchema).annotations({ default: undefined }),
  inviteCode: Schema.String.annotations({ default: "" }),
});

export type OrganisationForm = Schema.Schema.Type<typeof OrganisationFormSchema>;
