import type { CallSummary } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { callRecapPath } from "@reintersect/effect/schema";
import { Effect, Option, String } from "effect";
import { EVENT_CIRCLE_SELECT } from "./conversationSource";
import {
  enqueueAppEvents,
  eventCircle,
  eventText,
  eventTitle,
  queueAppEvent,
  workspaceLink,
} from "./payloads";
import { circleEventRecipients } from "./subscriptions";

interface EnqueueCallRecapReadyOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
  readonly summary: CallSummary;
}

const isoOrNull = (date: Date | null) =>
  Option.getOrNull(Option.map(Option.fromNullable(date), (value) => value.toISOString()));

export const enqueueCallRecapReady = Effect.fn("appEvents.enqueueCallRecapReady")(function* ({
  callId,
  transcriptVersion,
  summary,
}: EnqueueCallRecapReadyOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: {
      id: true,
      postId: true,
      title: true,
      startedAt: true,
      endedAt: true,
      team: { select: EVENT_CIRCLE_SELECT },
    },
  });
  const { team, postId } = call;

  if (team === null || postId === null) return;

  const installs = yield* circleEventRecipients(team, "call.recapReady");
  const title = Option.fromNullable(call.title).pipe(
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => summary.headline),
  );
  const events = yield* queueAppEvent({
    installs,
    type: "call.recapReady",
    data: {
      call: {
        id: call.id,
        conversationId: postId,
        ...eventCircle(team),
        title: eventTitle(title),
        recap: eventText(summary.overview.text),
        url: workspaceLink(team, callRecapPath({ teamSlug: team.slug, postId, callId: call.id })),
        version: transcriptVersion,
        startedAt: isoOrNull(call.startedAt),
        endedAt: isoOrNull(call.endedAt),
      },
    },
  });

  yield* enqueueAppEvents(events);
});
