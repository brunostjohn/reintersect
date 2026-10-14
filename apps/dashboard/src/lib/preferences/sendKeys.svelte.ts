import type { SendSurface } from "@reintersect/tiptap-svelte";
import type { SendKey, SendKeyPreferences } from "$lib/preferences/types";
import { IsPhone } from "@reintersect/ui";
import { PersistedState } from "runed";

export const SEND_KEY_PREFERENCES_STORAGE_PREFIX = "reintersect::preferences::send-key";

export const DEFAULT_SEND_KEY_PREFERENCES: SendKeyPreferences = {
  messages: "enter",
  replies: "mod-enter",
};

export const sendKeyPreferencesStorageKey = (userId: string) =>
  `${SEND_KEY_PREFERENCES_STORAGE_PREFIX}::${userId}`;

const isSendKey = (value: unknown): value is SendKey => value === "enter" || value === "mod-enter";

export class SendKeyPreferencesStore {
  readonly #stored: PersistedState<SendKeyPreferences>;
  readonly #isPhone = new IsPhone();

  constructor(userId: string) {
    this.#stored = new PersistedState<SendKeyPreferences>(
      sendKeyPreferencesStorageKey(userId),
      DEFAULT_SEND_KEY_PREFERENCES,
    );
  }

  #read(surface: keyof SendKeyPreferences) {
    const stored = this.#stored.current?.[surface];

    return isSendKey(stored) ? stored : DEFAULT_SEND_KEY_PREFERENCES[surface];
  }

  get messages() {
    return this.#read("messages");
  }

  get replies() {
    return this.#read("replies");
  }

  set(surface: keyof SendKeyPreferences, sendKey: SendKey) {
    this.#stored.current = { messages: this.messages, replies: this.replies, [surface]: sendKey };
  }

  get messagesSendOnEnter() {
    return this.messages === "enter" && !this.#isPhone.current;
  }

  get repliesSendOnEnter() {
    return this.replies === "enter" && !this.#isPhone.current;
  }

  sendsOnEnter(surface: SendSurface) {
    if (surface === "agentPrompt") return !this.#isPhone.current;
    if (surface === "messages" || surface === "circleChat") return this.messagesSendOnEnter;

    return this.repliesSendOnEnter;
  }
}
