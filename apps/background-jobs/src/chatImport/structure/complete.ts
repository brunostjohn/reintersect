import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { advanceImportedPostMemoryCursors } from "#chatImport/memoryCursor";
import { importAnalyticsSession } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";
import { openCircles } from "#circleChat/place/circle";
import { requestImportStoryDetection } from "#stories/jobs/importDetection";

interface ProposeImportedStatusesOptions {
  readonly importId: string;
  readonly circles: ReadonlyArray<string>;
}

const proposeImportedStatuses = Effect.fn("chatImport.structure.proposeStatuses")(function* ({
  importId,
  circles,
}: ProposeImportedStatusesOptions) {
  const scheduling = yield* CircleChatPeriodicScheduling;

  const open = yield* openCircles(circles);

  yield* Effect.forEach(
    open,
    ({ teamId }) =>
      scheduling.statusProposals({ teamId, requestKey: `${teamId}-chat-import-${importId}` }),
    { discard: true },
  );
});

interface FollowUpOptions<A, E, R> {
  readonly label: string;
  readonly importId: string;
  readonly effect: Effect.Effect<A, E, R>;
}

const logFailedFollowUp = <A, E, R>({ label, importId, effect }: FollowUpOptions<A, E, R>) =>
  effect.pipe(
    Effect.asVoid,
    Effect.catchAll((error) => Effect.logWarning(label, { importId, error })),
  );

export interface ImportFollowUpsOptions {
  readonly chatImport: ChatImportRow;
  readonly circles: ReadonlyArray<string>;
}

export const runImportFollowUps = Effect.fn("chatImport.structure.importFollowUps")(function* ({
  chatImport,
  circles,
}: ImportFollowUpsOptions) {
  const scheduling = yield* ChatImportScheduling;

  const importId = chatImport.id;

  yield* logFailedFollowUp({
    label: "Couldn't schedule status proposals for imported circles",
    importId,
    effect: proposeImportedStatuses({ importId, circles }),
  });
  yield* logFailedFollowUp({
    label: "Couldn't schedule reference binding for imported circle history",
    importId,
    effect: scheduling.bindReferences({ importId, source: "circle" }),
  });
  yield* logFailedFollowUp({
    label: "Couldn't schedule promises from imported history",
    importId,
    effect: scheduling.historyPromises({ importId }),
  });
  yield* logFailedFollowUp({
    label: "Couldn't advance memory cursors for imported conversations",
    importId,
    effect: advanceImportedPostMemoryCursors(importId),
  });
  yield* logFailedFollowUp({
    label: "Couldn't request Story detection for the import",
    importId,
    effect: requestImportStoryDetection({ organizationId: chatImport.organizationId, importId }),
  });
});

export interface MarkStructureCompletedOptions {
  readonly chatImport: ChatImportRow;
  readonly step: number;
  readonly circles: ReadonlyArray<string>;
  readonly nowMs: number;
}

export const markStructureCompleted = Effect.fn("chatImport.structure.markCompleted")(function* ({
  chatImport,
  step,
  circles,
  nowMs,
}: MarkStructureCompletedOptions) {
  const db = yield* PrismaService;

  const completed = yield* db.chatImport.updateMany({
    where: {
      id: chatImport.id,
      structureStep: step,
      structureStatus: { in: ["queued", "running"] },
    },
    data: {
      structureStatus: "completed",
      structureCompletedAt: new Date(nowMs),
    },
  });

  if (completed.count === 0) return false;

  const session = yield* importAnalyticsSession(chatImport);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_structure_completed", {
        import_id: chatImport.id,
        provider: chatImport.provider,
        circles: circles.length,
        messages: chatImport.structureMessagesTotal,
        messages_structured: chatImport.structureMessagesDone,
        conversations: chatImport.structureConversations,
        spent_usd: chatImport.structureSpentUsd,
        duration_ms: Math.max(0, nowMs - (chatImport.structureStartedAt?.getTime() ?? nowMs)),
        $insert_id: `chat-import-structure-completed-${chatImport.id}`,
      }),
  });

  return true;
});
