import type { AppConversationAgreedPayload } from "./schemas";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { createJob } from "#lib/jobs/index";
import { chatEventAudience } from "./chatCircle";
import { enqueueAppEvents, eventText, queueAppEvent } from "./payloads";
import { AppConversationAgreedPayloadSchema } from "./schemas";

const agreedEvents = Effect.fn("appEvents.conversationAgreedEvents")(function* ({
  teamId,
  postId,
  statement,
  sourceMessageIds,
  source,
  revision,
}: AppConversationAgreedPayload) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findFirst({
    where: { id: postId, teamId, post: { mergedIntoPostId: null } },
    select: { id: true },
  });

  if (card === null) return [];

  const audience = yield* chatEventAudience(teamId, "conversation.agreed");

  if (Option.isNone(audience)) return [];

  return yield* queueAppEvent({
    installs: audience.value.installs,
    type: "conversation.agreed",
    data: {
      conversationId: postId,
      circleId: teamId,
      statement: eventText(statement),
      sourceMessageIds,
      source,
      revision,
    },
  });
});

export const EmitAppConversationAgreedEvents = createJob({
  id: "emit-app-conversation-agreed-events",
  payload: AppConversationAgreedPayloadSchema,
  run: Effect.fn("EmitAppConversationAgreedEventsJob.run")(function* (payload) {
    const db = yield* PrismaService;

    const events = yield* agreedEvents(payload);

    yield* db
      .$transaction(enqueueAppEvents(events))
      .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(events)));
  }),
});
