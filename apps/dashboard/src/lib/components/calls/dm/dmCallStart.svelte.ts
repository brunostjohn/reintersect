import type { CallEntrySource } from "$lib/components/calls/callRecord";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { goto } from "$app/navigation";
import { dmCallHref } from "$lib/components/calls/callPaths";
import { useZeroMutation } from "$lib/components/zero";

export interface DmCallStartOptions {
  readonly partnerMemberId: string;
  readonly openCallId: string | undefined;
  readonly source: CallEntrySource;
}

class DmCallStartState {
  readonly #startedCallIds = new Set<string>();
  readonly #start = useZeroMutation(() => ({
    mutator: mutators.calls.startDm,
    settlement: "authoritative",
    errorMessage: m.calls_dm_start_failed(),
    onSuccess: ({ callId }) => {
      this.#startedCallIds.add(callId);
    },
  }));

  get pending() {
    return this.#start.isPending;
  }

  start = async ({ partnerMemberId, openCallId, source }: DmCallStartOptions) => {
    const state = { callEntry: { skipPreview: true, source } };

    if (openCallId !== undefined) {
      await goto(dmCallHref({ partnerMemberId, callId: openCallId }), { state });
      return;
    }

    if (this.#start.isPending) return;

    const callId = createId();

    await this.#start.mutate({
      callId,
      partnerMemberId,
      callerParticipantId: createId(),
      partnerParticipantId: createId(),
      messageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
    });

    if (!this.#startedCallIds.has(callId)) return;

    await goto(dmCallHref({ partnerMemberId, callId }), { state });
  };
}

export const useDmCallStart = () => new DmCallStartState();
