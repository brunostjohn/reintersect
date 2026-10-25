import { VOICE_ALREADY_NAMED_ENTITY } from "@reintersect/zero/mutations";
import { Schema } from "effect";

const AlreadyNamedSchema = Schema.Struct({
  _tag: Schema.Literal("AlreadyExistsException"),
  entityName: Schema.Literal(VOICE_ALREADY_NAMED_ENTITY),
});

export const isVoiceAlreadyNamed = Schema.is(
  Schema.Union(AlreadyNamedSchema, Schema.Struct({ details: AlreadyNamedSchema })),
);
