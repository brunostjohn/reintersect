import type { ConversationType } from "@reintersect/database/browser";
import type { JSONContent } from "@tiptap/core";
import type { ExecuteSource } from "$lib/analytics/types";
import type { AgentModelSelection } from "$lib/preferences/agentModel.svelte";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { mutators } from "@reintersect/zero";
import { analytics } from "$lib/analytics";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { openAgentRunsFor } from "$lib/components/teams/postView/agentRuns";
import { useZero } from "$lib/components/zero";
import { useAgentNoun } from "$lib/preferences";
import { standardErrorHandler } from "$lib/utils";

export interface ExecutePostOptions {
  postId: string;
  teamId: string;
  agent: ConversationType;
  model: AgentModelSelection;
  note?: JSONContent;
  focusReplyId?: string;
  source: ExecuteSource;
  skippedDialog: boolean;
  failureMessage?: string;
}

export const useExecutePost = () => {
  const z = useZero();
  const agentNoun = useAgentNoun();

  return async ({
    postId,
    teamId,
    agent,
    model,
    note,
    focusReplyId,
    source,
    skippedDialog,
    failureMessage = m.errors_execute_post_failed({ noun: agentNoun.lower }),
  }: ExecutePostOptions) => {
    const now = Date.now();
    const conversationId = createId();
    const posthogSessionId = currentAnalyticsSessionId();
    const { client, server } = z.mutate(
      mutators.ai.executePost({
        postId,
        conversationId,
        participantId: createId(),
        shareId: createId(),
        systemEventId: createId(),
        eventId: createUlid(now),
        assistantMessageId: createId(),
        assistantEventId: createUlid(now + 1),
        streamId: createId(),
        startedAt: now,
        conversationType: agent,
        modelProvider: model.provider,
        modelId: model.modelId,
        reasoningEffort: model.reasoningEffort,
        posthogSessionId,
        ...(focusReplyId !== undefined && { focusReplyId }),
        ...(note !== undefined && { note }),
      }),
    );

    void server
      .catch((error) => ({ type: "error" as const, error }))
      .then((result) => {
        if (result.type === "error") standardErrorHandler(failureMessage, result.error);
      });
    const optimistic = await client.catch((error) => ({ type: "error" as const, error }));

    if (optimistic.type === "error") {
      standardErrorHandler(failureMessage, optimistic.error);
      return false;
    }

    analytics.capture("post_execute_submitted", {
      post_id: postId,
      target_circle_id: teamId,
      conversation_id: conversationId,
      model_id: model.modelId,
      model_provider: model.provider,
      agent_kind: agent,
      skipped_dialog: skippedDialog,
      source,
    });
    openAgentRunsFor(postId);

    return true;
  };
};
