import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { mutators } from "@reintersect/zero";
import { goto } from "$app/navigation";
import { callPath } from "$lib/components/calls/callPaths";
import { useZeroMutation } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export interface ChatCallStartInputs {
  teamId: string;
  teamSlug: string;
}

export class ChatCallStartState {
  readonly #inputs: () => ChatCallStartInputs;
  readonly #flag;
  readonly #start;
  readonly #startedCallIds = new Set<string>();

  constructor(inputs: () => ChatCallStartInputs) {
    this.#inputs = inputs;
    this.#flag = useFeatureFlag(
      () => "calls",
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#start = useZeroMutation(() => ({
      mutator: mutators.circleChat.startCall,
      errorMessage: m.calls_start_failed(),
      onSuccess: ({ call }) => {
        this.#startedCallIds.add(call.callId);
      },
    }));
  }

  get enabled() {
    return this.#flag.flagValue === true;
  }

  get pending() {
    return this.#start.isPending;
  }

  start = async () => {
    if (this.#start.isPending) return;

    const { teamId, teamSlug } = this.#inputs();
    const callId = createId();
    const postId = createId();
    const createdAt = Date.now();

    await this.#start.mutate({
      teamId,
      entryId: createUlid(createdAt),
      createdAt,
      call: {
        callId,
        postId,
        teamId,
        mode: "instant",
        scheduledFor: null,
        invitees: [],
        inviteEmails: [],
      },
    });

    if (!this.#startedCallIds.has(callId)) return;

    await goto(callPath({ teamSlug, postId, callId }), {
      state: { callEntry: { skipPreview: false, source: "circle_chat" } },
    });
  };
}

export const useChatCallStart = (inputs: () => ChatCallStartInputs) =>
  new ChatCallStartState(inputs);
