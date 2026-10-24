import type { VisualReplyAudience, VisualReplyTarget } from "./types.ts";
import { Effect, HashSet, Option } from "effect";
import { Audience } from "#ai/tools/audience";
import { loadCircleAudience } from "#circleAgent/circleAudience";
import { connectedCircleIds } from "#services/connectedCircles";

export const circleReplyAudience = Effect.fn("circleAgent.visualReply.circleReplyAudience")(
  function* ({ organizationId, circleId, postId, reader }: VisualReplyTarget) {
    const connected = yield* connectedCircleIds([circleId]);
    const allowedCircleIds = yield* Effect.if(HashSet.has(connected, circleId), {
      onTrue: () => Effect.succeed([circleId]),
      onFalse: () => loadCircleAudience({ circleId, orgId: organizationId }),
    });

    return {
      reader,
      scope: Audience.Circle({
        circleId,
        allowedCircleIds,
        sourcePostId: postId,
        sourceReplyId: Option.none(),
      }),
    } satisfies VisualReplyAudience;
  },
);
