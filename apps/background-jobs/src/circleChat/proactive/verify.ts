import type { ProactiveCandidate } from "./candidate.ts";
import type { DetectionResult } from "./types.ts";
import { Effect, Either, Option } from "effect";
import { openCircle } from "#circleChat/place/circle";
import { detectAndSchedule } from "./detect.ts";
import { candidateAnchor } from "./detectionLog.ts";

export interface VerifyProactiveCandidateOptions {
  readonly teamId: string;
  readonly requestKey: string;
  readonly candidate: ProactiveCandidate;
}

export const verifyProactiveCandidate = Effect.fn("circleChat.proactive.verify")(function* ({
  teamId,
  requestKey,
  candidate,
}: VerifyProactiveCandidateOptions) {
  const opened = yield* openCircle(teamId, { work: "local" });

  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.request_key": requestKey,
    "circle_chat.proactive.act": candidate._tag,
    "circle_chat.proactive.circle_skip": Either.match(opened, {
      onLeft: (reason) => reason,
      onRight: () => "open",
    }),
  });

  if (Either.isLeft(opened)) return Option.none<DetectionResult>();

  const result = yield* detectAndSchedule({
    lane: "sweep",
    scope: opened.right,
    postId: candidate.postId,
    anchorMessageId: candidateAnchor(candidate),
    act: candidate._tag,
    connectionMemberId: Option.none(),
  });

  return Option.some(result);
});
