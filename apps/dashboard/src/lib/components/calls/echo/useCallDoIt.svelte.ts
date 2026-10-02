import type { ExecuteSource } from "$lib/analytics/types";
import type {
  CallDoIt as CallDoItRelay,
  CallEcho,
  CallLiveItem,
  DoItStart,
} from "$lib/components/calls/types";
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

interface DoItTarget {
  readonly id: string;
  readonly task: string;
  readonly atMs: number | null;
  readonly source: ExecuteSource;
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

  start = (echo: CallEcho) =>
    this.#run({ id: echo.id, task: echo.text, atMs: echo.atMs, source: "call_request" });

  startItem = (item: CallLiveItem) =>
    this.#run({ id: item.id, task: item.text, atMs: item.atMs, source: "call_item" });

  async #run({ id, task, atMs, source }: DoItTarget): Promise<DoItStart> {
    const model = this.#model.selection;

    if (this.#gate.blocked) return "noModel";
    if (!this.#model.ready) return "failed";
    if (model === undefined) return "noModel";
    if (atMs === null) return "failed";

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
        note: doItNote(task),
        call: { callId, echoId: id, ...doItWindow(atMs) },
      }),
    );
    const optimistic = await client.catch(failed);

    if (optimistic.type === "error") return "failed";

    const accepted = await server.catch(failed);

    if (accepted.type === "error") return refusedDoItStart(this.#options.doIts, id);

    analytics.capture("post_execute_submitted", {
      post_id: postId,
      target_circle_id: teamId,
      conversation_id: conversationId,
      model_id: model.modelId,
      model_provider: model.provider,
      agent_kind: "reintersect",
      skipped_dialog: true,
      source,
      call_id: callId,
    });

    openAgentRunsFor(postId);

    return "started";
  }
}

export const useCallDoIt = (options: CallDoItOptions) => new CallDoIt(options);
