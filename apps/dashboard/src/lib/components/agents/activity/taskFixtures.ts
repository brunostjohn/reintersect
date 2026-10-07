import type { ConversationTask } from "./types";

export const FIXTURE_CONVERSATION_ID = "conversation-fixture";

type TaskFixtureFields = Partial<ConversationTask> & Pick<ConversationTask, "id" | "kind">;

export const conversationTask = (fields: TaskFixtureFields): ConversationTask => ({
  conversationId: FIXTURE_CONVERSATION_ID,
  description: "",
  state: "Running",
  commandId: null,
  repositoryId: null,
  initiatedByMemberId: null,
  toolCallId: null,
  assistantMessageId: null,
  summary: null,
  activity: null,
  continuationState: "Disabled",
  continuationClaimId: null,
  continuationClaimedAt: null,
  continuationConsumedAt: null,
  subagentConversationId: null,
  harnessAgentId: null,
  startedAt: 0,
  finishedAt: null,
  createdAt: fields.startedAt ?? 0,
  updatedAt: fields.startedAt ?? 0,
  ...fields,
});
