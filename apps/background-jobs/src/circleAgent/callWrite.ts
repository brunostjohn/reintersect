import type { ScheduleCircleCallOptions } from "./callTypes";
import { PrismaService } from "@reintersect/database";
import { getCallPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { CreateCallArgsSchema } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { AgentCallNotScheduledError, CircleAgentCallCreation } from "./callTypes";

export const scheduleCircleCall = Effect.fn("circleAgent.scheduleCall")(function* ({
  turn,
  member,
  circle,
  call,
}: ScheduleCircleCallOptions) {
  const db = yield* PrismaService;
  const calls = yield* CircleAgentCallCreation;

  const { postId } = turn;
  const { callId } = call;

  yield* Effect.annotateCurrentSpan({ "circle_agent.post_id": postId, "call.id": callId });

  const existing = yield* db.call
    .findUnique({ where: { id: callId }, select: { id: true } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(existing)) {
    const args = yield* Schema.decodeUnknown(CreateCallArgsSchema)({
      callId,
      postId,
      teamId: circle.id,
      mode: "scheduled",
      scheduledFor: call.scheduledFor,
      durationMinutes: call.durationMinutes,
      timeZone: call.timeZone,
      ...(call.title === null ? {} : { title: call.title }),
      invitees: call.invitees,
      inviteEmails: call.inviteEmails,
    }).pipe(Effect.mapError(() => new AgentCallNotScheduledError({ postId, callId })));

    yield* calls.createCall({ args, member });
  }

  return getCallPermalink({ origin: appUrl, callId, postId, teamSlug: circle.slug });
});
