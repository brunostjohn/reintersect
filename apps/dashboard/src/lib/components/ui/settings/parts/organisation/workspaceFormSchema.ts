import { Schema } from "effect";

export const WorkspaceFormSchema = Schema.Struct({
  name: Schema.String.annotations({
    default: "",
  }).pipe(Schema.minLength(1)),
});

export type WorkspaceForm = Schema.Schema.Type<typeof WorkspaceFormSchema>;
