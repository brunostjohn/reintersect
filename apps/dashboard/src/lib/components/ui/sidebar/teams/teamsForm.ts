import { m } from "@reintersect/copy/messages";
import { Schema } from "effect";
import er from "emoji-regex";

const emojiRegex = er();

export const teamsFormSchema = Schema.Struct({
  name: Schema.String.pipe(
    Schema.minLength(1, { message: () => m.sidebar_circles_form_name_required() }),
  ),
  slug: Schema.String.pipe(
    Schema.minLength(1, { message: () => m.sidebar_circles_form_slug_required() }),
    Schema.pattern(/^[a-z0-9-]+$/, {
      message: () => m.sidebar_circles_form_slug_invalid(),
    }),
  ),
  emoji: Schema.String.pipe(
    Schema.pattern(emojiRegex, { message: () => m.sidebar_circles_form_emoji_required() }),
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
