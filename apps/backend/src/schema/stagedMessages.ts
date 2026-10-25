import { StagedFailedLocalIdsSchema } from "@reintersect/database/browser";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Schema } from "effect";

export const StagedMessagePath = Schema.Struct({ messageId: Cuid2Schema });

const PublishStagedCircleMessagePayload = Schema.Struct({
  kind: Schema.Literal("circle"),
  content: TiptapContentSchema,
});

const PublishStagedDirectMessagePayload = Schema.Struct({
  kind: Schema.Literal("direct"),
  content: TiptapContentSchema,
  conversationId: Cuid2Schema,
  reverseConversationId: Cuid2Schema,
});

export const PublishStagedMessagePayload = Schema.Union(
  PublishStagedCircleMessagePayload,
  PublishStagedDirectMessagePayload,
);

export type PublishStagedMessage = typeof PublishStagedMessagePayload.Type;

export const PublishedStagedMessageSchema = Schema.Struct({ published: Schema.Literal(true) });

export const DroppedStagedMessageSchema = Schema.Struct({ dropped: Schema.Boolean });

export const MarkStagedMessageFailedPayload = Schema.Struct({
  failedLocalIds: StagedFailedLocalIdsSchema,
});

export type MarkStagedMessageFailed = typeof MarkStagedMessageFailedPayload.Type;

export const MarkedStagedMessageFailedSchema = Schema.Struct({ marked: Schema.Literal(true) });
