import { Schema } from "effect";
import {
  AuthorKindSchema,
  IsoTimestampSchema,
  MessageSourceSchema,
  ShortTextSchema,
  TITLE_MAX_LENGTH,
} from "#contract/index";
import { ScriptEventSchema } from "./events.ts";
import { ScriptExpectationsSchema, StructurerMistakeSchema } from "./expectations.ts";
import { ConversationKeySchema, ScriptIdSchema } from "./primitives.ts";

export const ScriptCircleSchema = Schema.Struct({
  id: ScriptIdSchema,
  name: ShortTextSchema,
  source: MessageSourceSchema,
});

export const ScriptPersonSchema = Schema.Struct({
  id: ScriptIdSchema,
  name: ShortTextSchema,
  kind: AuthorKindSchema,
});

export const ScriptConversationSchema = Schema.Struct({
  key: ConversationKeySchema,
  circleId: ScriptIdSchema,
  title: ShortTextSchema.pipe(Schema.maxLength(TITLE_MAX_LENGTH)),
});

export const ChatScriptSchema = Schema.Struct({
  id: ScriptIdSchema,
  title: ShortTextSchema,
  description: ShortTextSchema,
  startAt: IsoTimestampSchema,
  circles: Schema.NonEmptyArray(ScriptCircleSchema),
  people: Schema.NonEmptyArray(ScriptPersonSchema),
  conversations: Schema.Array(ScriptConversationSchema),
  events: Schema.Array(ScriptEventSchema),
  expectations: ScriptExpectationsSchema,
  mistakes: Schema.Array(StructurerMistakeSchema),
});

export type ScriptCircle = typeof ScriptCircleSchema.Type;
export type ScriptPerson = typeof ScriptPersonSchema.Type;
export type ScriptConversation = typeof ScriptConversationSchema.Type;
export type ChatScript = typeof ChatScriptSchema.Type;
export type ChatScriptEncoded = typeof ChatScriptSchema.Encoded;
