import { Schema } from "effect";

export const DiscordGatewaySessionSchema = Schema.Struct({
  sessionId: Schema.String,
  resumeURL: Schema.String,
  sequence: Schema.Number,
  shardCount: Schema.Number,
  shardId: Schema.Number,
});
