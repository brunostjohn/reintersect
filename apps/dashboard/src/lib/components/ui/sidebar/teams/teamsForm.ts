import { Schema } from "effect";
import er from "emoji-regex";

const emojiRegex = er();

export const teamsFormSchema = Schema.Struct({
  name: Schema.String.pipe(Schema.minLength(1, { message: () => "Name cannot be empty" })),
  slug: Schema.String.pipe(
    Schema.minLength(1, { message: () => "Slug cannot be empty" }),
    Schema.pattern(/^[a-z0-9-]+$/, {
      message: () => "Slug can only contain lowercase letters, numbers, and hyphens",
    }),
  ),
  emoji: Schema.String.pipe(
    Schema.pattern(emojiRegex, { message: () => "Please select an emoji" }),
  ),
  visibility: Schema.Union(
    Schema.Literal("public"),
    Schema.Literal("private"),
    Schema.Literal("connect"),
  ).pipe(
    Schema.propertySignature,
    Schema.withConstructorDefault(() => "public"),
  ),
}).pipe(Schema.mutable);

export type TeamsFormSchema = Schema.Schema.Type<typeof teamsFormSchema>;
