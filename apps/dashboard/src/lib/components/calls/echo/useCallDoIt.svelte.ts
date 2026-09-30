import type { CallDoIt as CallDoItRelay, CallEcho, DoItStart } from "$lib/components/calls/types";
import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { mutators } from "@reintersect/zero";
import { analytics } from "$lib/analytics";
import { currentAnalyticsSessionId } from "$lib/analytics/session";
import { DefaultAgentModelStore } from "$lib/components/agents/composer";
import { useModelProviderGate } from "$lib/components/agents/hooks";
import { useAuthContext } from "$lib/components/authGuard/context";
import { openAgentRunsFor } from "$lib/components/teams/postView/agentRuns";
import { useZero } from "$lib/components/zero";
import { doItNote, doItWindow, refusedDoItStart } from "./doIt";

export interface CallDoItOptions {
  readonly callId: string;
  readonly postId: string;
  readonly teamId: string;
  readonly doIts: () => readonly CallDoItRelay[];
}

const failed = () => ({ type: "error" as const });

class CallDoIt {
  readonly #options: CallDoItOptions;
  readonly #z = useZero();
  readonly #gate = useModelProviderGate();
  readonly #model = new DefaultAgentModelStore(useAuthContext().userId);
  readonly #blocked = $derived(
    this.#gate.blocked || (this.#model.ready && this.#model.selection === undefined),
  );

  constructor(options: CallDoItOptions) {
    this.#options = options;
  }

  get blocked() {
    return this.#blocked;
  }

  start = async (echo: CallEcho): Promise<DoItStart> => {
    const model = this.#model.selection;

    if (this.#gate.blocked) return "noModel";
    if (!this.#model.ready) return "failed";
    if (model === undefined) return "noModel";
    if (echo.atMs === null) return "failed";

    const { callId, postId, teamId } = this.#options;
    const now = Date.now();
    const conversationId = createId();
    const { client, server } = this.#z.mutate(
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
        modelProvider: model.provider,
        modelId: model.modelId,
        reasoningEffort: model.reasoningEffort,
        posthogSessionId: currentAnalyticsSessionId(),
        note: doItNote(echo.text),
        call: { callId, echoId: echo.id, ...doItWindow(echo.atMs) },
      }),
    );
    const optimistic = await client.catch(failed);

    if (optimistic.type === "error") return "failed";

    const accepted = await server.catch(failed);

    if (accepted.type === "error") return refusedDoItStart(this.#options.doIts, echo.id);

    analytics.capture("post_execute_submitted", {
      post_id: postId,
      target_circle_id: teamId,
      conversation_id: conversationId,
      model_id: model.modelId,
      model_provider: model.provider,
      skipped_dialog: true,
      source: "call_request",
      call_id: callId,
    });

    openAgentRunsFor(postId);

    return "started";
  };
}

export const useCallDoIt = (options: CallDoItOptions) => new CallDoIt(options);
