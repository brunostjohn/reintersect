import { PrismaService } from "@reintersect/database";
import { conversationPath } from "@reintersect/effect/schema";
import { Effect } from "effect";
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

export const enqueueDecisionEvents = Effect.fn("appEvents.enqueueDecision")(function* (
  decisionId: string,
) {
  const db = yield* PrismaService;

  const decision = yield* db.teamMessageBoardPostDecision.findUniqueOrThrow({
    where: { id: decisionId },
    select: {
      id: true,
      postId: true,
      titleText: true,
      summaryText: true,
      createdAt: true,
      post: { select: { team: { select: EVENT_CIRCLE_SELECT } } },
    },
  });
  const version = yield* db.teamMessageBoardPostDecision.count({
    where: { postId: decision.postId },
  });
  const type = version > 1 ? "decision.updated" : "decision.published";
  const circle = decision.post.team;
  const installs = yield* circleEventRecipients(circle, type);
  const events = yield* queueAppEvent({
    installs,
    type,
    data: {
      decision: {
        id: decision.id,
        conversationId: decision.postId,
        ...eventCircle(circle),
        title: eventTitle(decision.titleText),
        summary: eventText(decision.summaryText),
        url: workspaceLink(
          circle,
          conversationPath({ teamSlug: circle.slug, postId: decision.postId }),
        ),
        version,
        publishedAt: decision.createdAt.toISOString(),
      },
    },
  });

  yield* enqueueAppEvents(events);
});
