import { Schema } from "effect";

const IdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128));

export const AppBuilderGrantSchema = Schema.Struct({
  memberId: IdSchema,
  userId: IdSchema,
  workspaceId: IdSchema,
  conversationId: IdSchema,
});

export const AppBuilderGrantJson = Schema.parseJson(AppBuilderGrantSchema);
