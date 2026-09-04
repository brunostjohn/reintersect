import type { PersonConversation } from "./usePersonReadState.svelte";
import { createId } from "@paralleldrive/cuid2";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";

interface UsePersonMuteStateOptions {
  personId: string;
  conversation: PersonConversation | undefined;
}

class PersonMuteState {
  #z = useZero();
  #options: UsePersonMuteStateOptions;

  constructor(options: () => UsePersonMuteStateOptions) {
    this.#options = $derived(options());
  }

  get isMuted() {
    return this.#options.conversation?.notificationsMutedAt != null;
  }

  toggle = () => {
    const { personId } = this.#options;

    if (this.isMuted) {
      this.#z.mutate(mutators.message.unmute({ fromMemberId: personId }));
      return;
    }

    this.#z.mutate(mutators.message.mute({ fromMemberId: personId, conversationId: createId() }));
  };
}

export const usePersonMuteState = (options: () => UsePersonMuteStateOptions) =>
  new PersonMuteState(options);

export type PersonMuteStateStore = ReturnType<typeof usePersonMuteState>;
