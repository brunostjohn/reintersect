import { UI_MESSAGE_STREAM_HEADERS } from "ai";
import { Duration, Schema } from "effect";

export const GENERATION_HANDOFF_TIMEOUT = Duration.seconds(15);
export const RESUME_ACK_RETRY_INTERVAL = Duration.millis(100);
export const RESUME_ACK_TIMEOUT = Duration.seconds(3);
export const PENDING_STREAM_POLL_INTERVAL = Duration.millis(100);
export const STREAM_CREATION_RECHECK_INTERVAL = Duration.seconds(1);

export class StreamStillPendingError extends Schema.TaggedError<StreamStillPendingError>()(
  "StreamStillPendingError",
  {},
) {}

export const SSE_RESPONSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  "X-Accel-Buffering": "no",
  Connection: "keep-alive",
  ...UI_MESSAGE_STREAM_HEADERS,
};
