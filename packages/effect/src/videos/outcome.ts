import type { VideoFailureReason, VideoTransitionOutcome } from "./types";
import { Option } from "effect";

export const unchangedOutcome = (fileUploadId: string): VideoTransitionOutcome => ({
  fileUploadId,
  becameReady: false,
  becameErrored: false,
  failureReason: Option.none(),
  transcriptTrackToFetch: Option.none(),
  transcriptBecameFailed: false,
});

export interface ErroredOutcomeOptions {
  readonly fileUploadId: string;
  readonly count: number;
  readonly reason: VideoFailureReason;
}

export const erroredOutcome = ({ fileUploadId, count, reason }: ErroredOutcomeOptions) => ({
  ...unchangedOutcome(fileUploadId),
  becameErrored: count > 0,
  failureReason: Option.liftPredicate(reason, () => count > 0),
});
