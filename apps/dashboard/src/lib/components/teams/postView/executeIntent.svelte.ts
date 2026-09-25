import type { ExecuteSource } from "$lib/analytics/types";
import { m } from "@reintersect/copy/messages";
import { DefaultAgentModelStore } from "$lib/components/agents/composer";
import { useModelProviderGate } from "$lib/components/agents/hooks";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useExecutePost } from "$lib/hooks/useExecutePost.svelte";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { useAgentNoun } from "$lib/preferences";
import { getExecuteBlockedReason } from "./executeGate";

export interface ExecuteRequest {
  skipDialog: boolean;
  focusReplyId?: string;
}

export interface ExecuteIntentInputs {
  postId: string;
  teamId: string;
  source: ExecuteSource;
  onOpenDialog: () => void;
}

export class ExecuteIntentState {
  readonly #inputs: () => ExecuteIntentInputs;
  readonly #flag;
  readonly #gate;
  readonly #agentNoun;
  readonly #defaultModel: DefaultAgentModelStore;
  readonly #execute;
  readonly #blockedReason;
  #pending = $state(false);

  constructor(inputs: () => ExecuteIntentInputs) {
    this.#inputs = inputs;
    this.#flag = useFeatureFlag(
      () => "agents",
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#gate = useModelProviderGate();
    this.#agentNoun = useAgentNoun();
    this.#defaultModel = new DefaultAgentModelStore(useAuthContext().userId);
    this.#execute = useExecutePost();
    this.#blockedReason = $derived(
      getExecuteBlockedReason({
        blockedBy: this.#gate.blockedBy,
        staleProviders: this.#gate.staleProviders,
        agentNoun: this.#agentNoun,
      }),
    );
  }

  get enabled() {
    return this.#flag.flagValue;
  }

  get label() {
    return m.circles_execute_with_noun({ noun: this.#agentNoun.lower });
  }

  get blockedReason() {
    return this.#blockedReason;
  }

  get blockedBy() {
    return this.#gate.blockedBy;
  }

  get pending() {
    return this.#pending;
  }

  request = async ({ skipDialog, focusReplyId }: ExecuteRequest) => {
    if (this.#blockedReason !== undefined || this.#pending) return;

    const { postId, teamId, source, onOpenDialog } = this.#inputs();
    const model = this.#defaultModel.selection;

    if (!skipDialog || model === undefined) {
      onOpenDialog();
      return;
    }

    this.#pending = true;
    await this.#execute({
      postId,
      teamId,
      model,
      source,
      focusReplyId,
      skippedDialog: true,
    }).finally(() => {
      this.#pending = false;
    });
  };
}

export const useExecuteIntent = (inputs: () => ExecuteIntentInputs) =>
  new ExecuteIntentState(inputs);
