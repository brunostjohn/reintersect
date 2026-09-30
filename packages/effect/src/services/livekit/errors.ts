import { Schema } from "effect";
import { ServerError } from "livekit-server-sdk";

export const LiveKitOperation = Schema.Literal(
  "ensureRoom",
  "mintToken",
  "listRooms",
  "listParticipants",
  "removeParticipant",
  "deleteRoom",
  "updateParticipant",
  "sendData",
);
export type LiveKitOperation = Schema.Schema.Type<typeof LiveKitOperation>;

export class LiveKitError extends Schema.TaggedError<LiveKitError>()("LiveKitError", {
  operation: LiveKitOperation,
  message: Schema.String,
  code: Schema.NullOr(Schema.String),
}) {}

export const LIVEKIT_NOT_FOUND_CODE = "not_found";
export const LIVEKIT_ALREADY_EXISTS_CODE = "already_exists";

export const toLiveKitError = (operation: LiveKitOperation) => (error: unknown) =>
  new LiveKitError({
    operation,
    message: error instanceof Error ? error.message : "The LiveKit request failed",
    code: error instanceof ServerError ? (error.code ?? null) : null,
  });
