import type { NotificationMuteChoice } from "@reintersect/zero/mutations";
import type { PersonConversation } from "./usePersonReadState.svelte";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { useZeroMutation } from "$lib/components/zero";
import { useNotificationMuteWindow } from "./useNotificationMuteWindow.svelte";

interface UsePersonMuteStateOptions {
  personId: string;
  conversation: PersonConversation | undefined;
}

class PersonMuteState {
  #options: UsePersonMuteStateOptions;
  #window = useNotificationMuteWindow(() => this.#options.conversation);
  #mute = useZeroMutation(() => ({
    mutator: mutators.message.mute,
    errorMessage: m.people_mute_failed(),
  }));
  #unmute = useZeroMutation(() => ({
    mutator: mutators.message.unmute,
    errorMessage: m.people_unmute_failed(),
  }));

  constructor(options: () => UsePersonMuteStateOptions) {
    this.#options = $derived(options());
  }

  get isReady() {
    return true;
  }

  get isMuted() {
    return this.#window.isMuted;
  }

  get isPending() {
    return this.#mute.isPending || this.#unmute.isPending;
  }

  get mutedAt() {
    return this.#window.mutedAt;
  }

  get mutedUntil() {
    return this.#window.mutedUntil;
  }

  setMute = (choice: NotificationMuteChoice) => {
    const fromMemberId = this.#options.personId;

    if (choice.preset === null) return this.#unmute.mutate({ fromMemberId });

    return this.#mute.mutate({ fromMemberId, conversationId: createId(), ...choice });
  };
}

export const usePersonMuteState = (options: () => UsePersonMuteStateOptions) =>
  new PersonMuteState(options);

export type PersonMuteStateStore = ReturnType<typeof usePersonMuteState>;
