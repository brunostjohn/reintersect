import type { AppConversationUpdatedPayload } from "./schemas";
import { PrismaService } from "@reintersect/database";
import {
  changedConversationFields,
  conversationChangeSource,
  loadAppConversationSnapshots,
} from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { EmitAppConversationUpdatedEventsDefinition } from "#jobDefinitions/conversationUpdates";
import { implementJob } from "#lib/jobs/index";
import { chatEventAudience } from "./chatCircle";
import { enqueueAppEvents, eventTitle, queueAppEvent } from "./payloads";

const updatedEvents = Effect.fn("appEvents.conversationUpdatedEvents")(function* ({
  teamId,
  postId,
  baseline,
}: AppConversationUpdatedPayload) {
  const snapshot = Array.findFirst(
    yield* loadAppConversationSnapshots([postId]),
    (found) => found.teamId === teamId && !found.merged,
  );

  if (Option.isNone(snapshot)) return [];

  const card = snapshot.value;
  const changed = changedConversationFields(baseline, card);

  if (!Array.isNonEmptyReadonlyArray(changed)) return [];

  const audience = yield* chatEventAudience(teamId, "conversation.updated");

  if (Option.isNone(audience)) return [];

  return yield* queueAppEvent({
    installs: audience.value.installs,
    type: "conversation.updated",
    data: {
      conversationId: card.postId,
      circleId: card.teamId,
      title: eventTitle(card.title),
      line: Option.getOrNull(Option.map(Option.fromNullable(card.line), eventTitle)),
      status: {
        phase: card.phase,
        label: Option.getOrNull(Option.map(Option.fromNullable(card.label), eventTitle)),
      },
      waitingOn: Array.map(card.waitingOn, ({ memberId, name }) => ({
        memberId,
        name: eventTitle(name),
      })),
      changed,
      source: conversationChangeSource(changed, card),
      revision: card.revision,
    },
  });
});

export const EmitAppConversationUpdatedEvents = implementJob(
  EmitAppConversationUpdatedEventsDefinition,
  {
    run: Effect.fn("EmitAppConversationUpdatedEventsJob.run")(function* (payload) {
      const db = yield* PrismaService;

      const events = yield* updatedEvents(payload);

      yield* db
        .$transaction(enqueueAppEvents(events))
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(events)));
    }),
  },
);
