import type { RunSteerMessage, RunSteerTarget, RunSteerVia } from "./types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect } from "effect";
import { forwardSteer } from "./forward";
import { leaveRunSteerNote } from "./note";
import { RunSteerForward } from "./types";

export interface DeliverSteerOptions {
  readonly target: RunSteerTarget;
  readonly message: RunSteerMessage;
  readonly via: RunSteerVia;
}

export const deliverSteer = Effect.fn("circleChat.runSteer.deliver")(function* ({
  target,
  message,
  via,
}: DeliverSteerOptions) {
  const analytics = yield* AnalyticsService;

  const forwarded = yield* forwardSteer({ target, message });

  if (!RunSteerForward.$is("Forwarded")(forwarded)) return { forwarded, noted: false };

  const noted = yield* leaveRunSteerNote({ target, message });

  yield* analytics
    .forSubject({
      circleId: target.circle.teamId,
      memberId: message.authorMemberId,
      orgId: target.circle.organizationId,
      userId: message.authorUserId,
    })
    .capture("circle_agent_run_steered", {
      via,
      from_owner: forwarded.fromOwner,
      $insert_id: `circle-agent-run-steered-${forwarded.queueRowId}`,
    });

  return { forwarded, noted };
});
