import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ConversationType } from "@reintersect/database/browser";
import type { AutoShareIntent } from "$lib/components/agents/conversation/draftSharing.svelte";
import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
import type { AgentUserContent } from "./optimisticTurn";
import type { PendingSend } from "./pendingSendTypes";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { Match, Option } from "effect";
import { markSendReveal } from "$lib/components/agents/model";

const autoShareChoice = (intent: AutoShareIntent) =>
  Match.value(intent).pipe(
    Match.when("share", () => ({ _tag: "share" as const, shareId: createId() })),
    Match.when("keepPrivate", () => ({ _tag: "keepPrivate" as const })),
    Match.exhaustive,
  );

export interface BuildStartGenerationArgsOptions {
  conversationId: string;
  conversationType: ConversationType;
  content: AgentUserContent;
  model: AgentModelSelection;
  attachmentIds: readonly string[];
  now: number;
  posthogSessionId: string | undefined;
  messageId?: string;
  autoShare?: AutoShareIntent;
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
  autoShare,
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
    autoShare: Option.getOrUndefined(Option.map(Option.fromNullable(autoShare), autoShareChoice)),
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
