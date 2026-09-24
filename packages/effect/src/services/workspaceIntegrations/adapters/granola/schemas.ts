import { Schema } from "effect";
import { GranolaWebhookEventTypeSchema } from "#schema/integrations";

export const GranolaWebhookEventSchema = Schema.Struct({
  event_id: Schema.String,
  event_type: GranolaWebhookEventTypeSchema,
  note_id: Schema.String,
  occurred_at: Schema.String,
});

export type GranolaWebhookEvent = Schema.Schema.Type<typeof GranolaWebhookEventSchema>;
