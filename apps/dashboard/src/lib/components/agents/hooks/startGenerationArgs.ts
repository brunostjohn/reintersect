import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationType } from "@reintersect/database/browser";
import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
import type { AgentUserContent } from "./optimisticTurn";
import type { PendingSend } from "./pendingSendTypes";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { markSendReveal } from "$lib/components/agents/model";

export interface BuildStartGenerationArgsOptions {
  conversationId: string;
  conversationType: ConversationType;
  content: AgentUserContent;
  model: AgentModelSelection;
  attachmentIds: readonly string[];
  now: number;
  posthogSessionId: string | undefined;
  messageId?: string;
}

export const buildStartGenerationArgs = ({
  conversationId,
  conversationType,
  content,
  model,
  attachmentIds,
  now,
  posthogSessionId,
  messageId = createId(),
}: BuildStartGenerationArgsOptions) => {
  const assistantMessageId = createId();
  const streamId = createId();
  const participantId = createId();
  const queueRowId = createId();
  const eventId = createUlid(now);
  const assistantEventId = createUlid(now + 1);
  const startedAt = markSendReveal({ userMessageId: messageId, assistantMessageId });
  const start = {
    conversationId,
    streamId,
    eventId,
    assistantMessageId,
    assistantEventId,
    participantId,
    startedAt,
    conversationType,
    modelProvider: model.provider,
    modelId: model.modelId,
    reasoningEffort: model.reasoningEffort,
    posthogSessionId,
    userMessage: { id: messageId, content },
    queueRowId,
    attachmentIds: [...attachmentIds],
  };
  const message: AgentUIMessage = {
    id: messageId,
    role: "user",
    parts: [{ type: "data-userContent", data: content }],
  };
  const receipt: PendingSend = {
    id: messageId,
    conversationId,
    conversationType,
    message,
    mutation: { kind: "start", args: start },
    status: "sending",
    startedAt,
  };

  return { start, receipt };
};
