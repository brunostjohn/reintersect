import type { ExecuteCallWindow, ExecuteVoiceMemoWindow } from "@reintersect/effect/schema";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import type { DoItStart } from "$lib/components/calls/types";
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
import { doItNote } from "./doIt";

export type OneTapDoItContext =
  | { readonly task: string; readonly call: ExecuteCallWindow }
  | { readonly task: string; readonly voiceMemo: ExecuteVoiceMemoWindow };

export type OneTapDoItAnalytics = Pick<
  FrontendAnalyticsEventProperties["post_execute_submitted"],
  "source" | "call_id" | "voice_memo_id"
>;

export interface OneTapDoItOptions<Target> {
  readonly postId: () => string | null;
  readonly teamId: () => string | null;
  readonly context: (target: Target) => OneTapDoItContext | null;
  readonly analytics: (target: Target) => OneTapDoItAnalytics;
  readonly refused?: (target: Target) => Promise<DoItStart>;
}

const failed = () => ({ type: "error" as const });

class OneTapDoIt<Target> {
  readonly #options: OneTapDoItOptions<Target>;
  readonly #z = useZero();
  readonly #gate = useModelProviderGate();
  readonly #model = new DefaultAgentModelStore(useAuthContext().userId);
  readonly #blocked = $derived(
    this.#gate.blocked || (this.#model.ready && this.#model.selection === undefined),
  );

  constructor(options: OneTapDoItOptions<Target>) {
    this.#options = options;
  }

  get blocked() {
    return this.#blocked;
  }

  start = async (target: Target): Promise<DoItStart> => {
    const model = this.#model.selection;
    const postId = this.#options.postId();
    const teamId = this.#options.teamId();
    const context = this.#options.context(target);

    if (this.#gate.blocked) return "noModel";
    if (!this.#model.ready) return "failed";
    if (model === undefined) return "noModel";
    if (postId === null || teamId === null || context === null) return "failed";

    const { task, ...window } = context;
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
        ...window,
      }),
    );
    const optimistic = await client.catch(failed);

    if (optimistic.type === "error") return "failed";

    const accepted = await server.catch(failed);

    if (accepted.type === "error") return this.#options.refused?.(target) ?? "failed";

    analytics.capture("post_execute_submitted", {
      post_id: postId,
      target_circle_id: teamId,
      conversation_id: conversationId,
      model_id: model.modelId,
      model_provider: model.provider,
      agent_kind: "reintersect",
      skipped_dialog: true,
      ...this.#options.analytics(target),
    });

    openAgentRunsFor(postId);

    return "started";
  };
}

export type { OneTapDoIt };

export const useOneTapDoIt = <Target>(options: OneTapDoItOptions<Target>) =>
  new OneTapDoIt(options);
