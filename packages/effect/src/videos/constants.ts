import { Duration } from "effect";

export { MAX_VIDEO_UPLOAD_BYTES } from "#schema/videoMoments";

export const MUX_BUCKET = "mux";

export const VIDEO_STALE_AFTER = Duration.minutes(2);

export const VIDEO_UPLOAD_TIMEOUT = Duration.hours(25);

export const VIDEO_PROCESSING_TIMEOUT = Duration.hours(24);

export const VIDEO_TRANSCRIPT_WAIT = Duration.minutes(60);
