import type { CallEntrySource } from "./callRecord";
import type { CallMenuModel } from "./types";
import { m } from "@reintersect/copy/messages";
import { goto } from "$app/navigation";
import { callPath } from "./callPaths";
import { usePostCallsStateFor } from "./postCallsState.svelte";

export interface CallIntentInputs {
  postId: string;
  teamId: string;
  teamSlug: string;
  source: CallEntrySource;
}

export interface CallRequest {
  skipPreview: boolean;
  source?: CallEntrySource;
}

interface CallEnterOptions extends CallRequest {
  callId: string;
}

export class CallIntentState implements CallMenuModel {
  readonly #inputs: () => CallIntentInputs;
  readonly #calls;
  #pending = $state(false);

  constructor(inputs: () => CallIntentInputs) {
    this.#inputs = inputs;
    this.#calls = usePostCallsStateFor(() => {
      const { postId, teamId, teamSlug } = this.#inputs();

      return { postId, teamId, teamSlug };
    });
  }

  readonly #joinTarget = $derived.by(
    () => this.#calls.liveCall ?? this.#calls.liveMirror ?? this.#calls.joinableScheduled,
  );

  readonly #label = $derived.by(() => {
    if (this.#joinTarget === undefined) return m.calls_action_start();

    const present = this.#joinTarget.presentCount;

    return present > 0
      ? m.calls_action_join_with_present({ count: present })
      : m.calls_action_join();
  });

  get enabled() {
    return this.#calls.enabled;
  }

  get calls() {
    return this.#calls;
  }

  get joinTarget() {
    return this.#joinTarget;
  }

  get live() {
    return this.#calls.liveCall !== undefined || this.#calls.liveMirror !== undefined;
  }

  get label() {
    return this.#label;
  }

  get ready() {
    return this.#calls.ready;
  }

  get pending() {
    return this.#pending;
  }

  get schedule() {
    return this.#calls.openSchedule;
  }

  get copyLink() {
    const { primary } = this.#calls;

    return primary === null ? undefined : () => void this.#calls.copyLink(primary, "menu");
  }

  get upcomingAt() {
    const { liveCall, joinableScheduled, nextScheduled } = this.#calls;

    return liveCall === undefined && joinableScheduled === undefined
      ? (nextScheduled?.scheduledFor ?? null)
      : null;
  }

  get nowMs() {
    return this.#calls.nowMs;
  }

  request = async ({ skipPreview }: CallRequest) => {
    if (this.#pending || !this.#calls.ready) return;

    this.#pending = true;

    try {
      const callId = this.#joinTarget?.id ?? (await this.#calls.startInstant());

      if (callId !== undefined) await this.#enter({ callId, skipPreview });
    } finally {
      this.#pending = false;
    }
  };

  join = async (callId: string, { skipPreview, source }: CallRequest) => {
    if (this.#pending) return;

    this.#pending = true;

    try {
      await this.#enter({ callId, skipPreview, source });
    } finally {
      this.#pending = false;
    }
  };

  #enter = ({ callId, skipPreview, source }: CallEnterOptions) => {
    const { teamSlug, postId, source: inputSource } = this.#inputs();

    return goto(callPath({ teamSlug, postId, callId }), {
      state: { callEntry: { skipPreview, source: source ?? inputSource } },
    });
  };
}

export const useCallIntent = (inputs: () => CallIntentInputs) => new CallIntentState(inputs);
