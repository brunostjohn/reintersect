import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import {
  SYNC_AGENT_CONVERSATION_MESSAGES_JOB_ID,
  SyncAgentConversationMessagesToMeilisearchDefinition,
} from "#jobDefinitions/meilisearch/syncAgentConversationMessagesToMeilisearch";
import { implementJob } from "#lib/jobs/index";
import { logMemoryExtrasOff, memoryExtrasEnabled, memoryExtrasOn } from "#memory/extrasFlag";
import { SearchSyncScheduler } from "#services/searchSync";
import { loadAgentConversationDocument } from "./agentConversationDocuments";
import { loadAgentConversationMessageDocuments } from "./agentConversationMessageDocuments";
import { filterEquals, filterExcludingIds } from "./filters";

export const syncAgentConversationMessagesToMeilisearch = Effect.fn(
  "SyncAgentConversationMessagesToMeilisearchJob.run",
)(function* ({ conversationId }: { conversationId: string }) {
  const db = yield* PrismaService;
  const meilisearch = yield* MeilisearchService;

  const conversation = yield* db.memberAgentConversation
    .findUnique({ select: { organizationId: true }, where: { id: conversationId } })
    .pipe(Effect.map(Option.fromNullable));
  const enabled = yield* Option.match(conversation, {
    onNone: () => Effect.succeed(true),
    onSome: ({ organizationId }) =>
      memoryExtrasOn({
        job: SYNC_AGENT_CONVERSATION_MESSAGES_JOB_ID,
        organizationId,
      }),
  });

  if (!enabled) return;

  const documents = yield* loadAgentConversationMessageDocuments(conversationId);

  yield* meilisearch.agentMessages.addDocuments(documents).pipe(
    Effect.flatMap(({ taskUid }) => meilisearch.waitForTask(taskUid)),
    Effect.when(() => documents.length > 0),
  );

  const deleteTask = yield* meilisearch.agentMessages.deleteDocuments({
    filter: filterExcludingIds(
      filterEquals("conversationId", conversationId),
      Array.map(documents, ({ id }) => id),
    ),
  });
  yield* meilisearch.waitForTask(deleteTask.taskUid);

  const conversationDocument = yield* loadAgentConversationDocument(conversationId);

  yield* Option.match(conversationDocument, {
    onNone: () => meilisearch.agentConversations.deleteDocument(conversationId),
    onSome: (document) => meilisearch.agentConversations.addDocuments([document]),
  }).pipe(Effect.flatMap(({ taskUid }) => meilisearch.waitForTask(taskUid)));
});

interface ScheduleAgentMessagesSyncOptions {
  readonly conversationId: string;
  readonly organizationId: string;
  readonly userId: string;
}

export const scheduleAgentMessagesSyncForTurn = Effect.fn(
  "search.scheduleAgentMessagesSyncForTurn",
)(function* ({ conversationId, organizationId, userId }: ScheduleAgentMessagesSyncOptions) {
  const searchSync = yield* SearchSyncScheduler;

  const extrasOn = yield* memoryExtrasEnabled({ organizationId, userId });

  if (!extrasOn) {
    return yield* logMemoryExtrasOff({ job: "run-generation", organizationId });
  }

  yield* searchSync.scheduleAgentConversationMessagesSync(conversationId);
});

export const SyncAgentConversationMessagesToMeilisearch = implementJob(
  SyncAgentConversationMessagesToMeilisearchDefinition,
  { run: syncAgentConversationMessagesToMeilisearch },
);
