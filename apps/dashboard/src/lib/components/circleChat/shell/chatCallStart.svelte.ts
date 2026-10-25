import type { CallEntryState } from "$lib/components/calls/callRecord";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { createUlid } from "@reintersect/database/ulid";
import { mutators } from "@reintersect/zero";
import { goto } from "$app/navigation";
import { callPath } from "$lib/components/calls/callPaths";
import {
  abandonRoomStart,
  beginRoomStart,
  commitRoomStart,
} from "$lib/components/calls/room/roomStart";
import { loadMediaChoice } from "$lib/components/calls/savedMediaChoice";
import { useZeroMutation } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export interface ChatCallStartInputs {
  teamId: string;
  teamSlug: string;
}

type CallOrigin = "call" | "room";

const ENTRIES: Record<CallOrigin, CallEntryState> = {
  call: { skipPreview: false, source: "circle_chat" },
  room: { skipPreview: true, source: "circle_chat", room: true },
};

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
      onServerSettled: (_outcome, { call }) => commitRoomStart(call.callId),
    }));
  }

  get enabled() {
    return this.#flag.flagValue === true;
  }

  get pending() {
    return this.#start.isPending;
  }

  start = () => this.#begin("call");

  startRoom = () => this.#begin("room");

  #begin = async (origin: CallOrigin) => {
    if (this.#start.isPending) return;

    const { teamId, teamSlug } = this.#inputs();
    const callId = createId();
    const postId = createId();
    const createdAt = Date.now();

    if (origin === "room") {
      beginRoomStart({ callId, deviceId: loadMediaChoice().deviceIds.audioinput });
    }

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
        origin,
      },
    });

    if (!this.#startedCallIds.has(callId)) {
      abandonRoomStart(callId);
      return;
    }

    await goto(callPath({ teamSlug, postId, callId }), { state: { callEntry: ENTRIES[origin] } });
  };
}

export const useChatCallStart = (inputs: () => ChatCallStartInputs) =>
  new ChatCallStartState(inputs);
