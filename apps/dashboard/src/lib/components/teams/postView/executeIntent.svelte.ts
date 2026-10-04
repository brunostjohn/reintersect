import type { ExecuteSource } from "$lib/analytics/types";
import { m } from "@reintersect/copy/messages";
import { DefaultAgentModelStore } from "$lib/components/agents/composer";
import { agentAvailability, agentKindName } from "$lib/components/agents/composer/agentKind";
import { useModelProviderGate } from "$lib/components/agents/hooks";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
import { useAgentHarnessesFlag } from "$lib/hooks/useAgentHarnessesFlag.svelte";
import { useExecutePost } from "$lib/hooks/useExecutePost.svelte";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { useAgentNoun } from "$lib/preferences";
import { LastAgentKindStore } from "$lib/preferences/agentModel.svelte";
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
  readonly #harnessFlag;
  readonly #circleWritable;
  readonly #gate;
  readonly #agentNoun;
  readonly #lastAgentKind;
  readonly #defaultModel: DefaultAgentModelStore;
  readonly #execute;
  readonly #agent;
  readonly #model;
  readonly #blockedReason;
  #pending = $state(false);

  constructor(inputs: () => ExecuteIntentInputs) {
    const { userId } = useAuthContext();

    this.#inputs = inputs;
    this.#flag = useFeatureFlag(
      () => "agents",
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#harnessFlag = useAgentHarnessesFlag();
    this.#circleWritable = useCircleWritable();
    this.#gate = useModelProviderGate();
    this.#agentNoun = useAgentNoun();
    this.#lastAgentKind = new LastAgentKindStore(userId);
    this.#defaultModel = new DefaultAgentModelStore(userId, () => this.#agent ?? "reintersect");
    this.#execute = useExecutePost();
    this.#agent = $derived.by(() => {
      if (!this.#harnessFlag.flagValue) return "reintersect";
      if (this.#gate.loading) return undefined;

      return this.#lastAgentKind.resolve(
        agentAvailability({
          connected: this.#gate.connectedProviders,
          stale: this.#gate.staleProviders,
        }),
      );
    });
    this.#model = $derived(this.#agent === undefined ? undefined : this.#defaultModel.selection);
    this.#blockedReason = $derived(
      getExecuteBlockedReason({
        blockedBy: this.#gate.blockedBy,
        staleProviders: this.#gate.staleProviders,
        agentNoun: this.#agentNoun,
      }),
    );
  }

  get enabled() {
    return this.#circleWritable.current && this.#flag.flagValue;
  }

  get label() {
    const agent = this.#agent;

    if (agent === undefined || agent === "reintersect") {
      return m.circles_execute_with_noun({ noun: this.#agentNoun.lower });
    }

    return m.circles_execute_with_agent({ agent: agentKindName(agent) });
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
    const agent = this.#agent;
    const model = this.#model;

    if (!skipDialog || agent === undefined || model === undefined) {
      onOpenDialog();
      return;
    }

    this.#pending = true;
    await this.#execute({
      postId,
      teamId,
      agent,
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
