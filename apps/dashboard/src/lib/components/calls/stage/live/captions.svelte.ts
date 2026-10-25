import type { CallNoun } from "$lib/components/calls/callNoun.svelte";
import type { CallRoomView } from "$lib/components/calls/room/types";
import { m } from "@reintersect/copy/messages";
import { useKeyPress } from "./keyPress.svelte";

export type CaptionsBlock = "offRecord" | "unheard";

export interface CaptionsOptions {
  readonly room: () => Pick<CallRoomView, "listener" | "offRecord">;
  readonly enabled: () => boolean;
  readonly noun: () => CallNoun;
  readonly onToggled?: (on: boolean) => void;
}

const STORAGE_KEY = "reintersect.call.captions";

const CAPTIONS_KEY = "c";

const BLOCK_HINTS: Record<CaptionsBlock, (noun: CallNoun) => string> = {
  offRecord: (noun) => m.calls_stage_captions_off_record({ noun }),
  unheard: () => m.calls_stage_captions_unavailable(),
};

const readStorage = () => {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
};

class CaptionsPreference {
  #on = $state(readStorage());

  get on() {
    return this.#on;
  }

  set on(on: boolean) {
    this.#on = on;

    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, on ? "on" : "off");
    } catch {
      return;
    }
  }
}

export const captionsPreference = new CaptionsPreference();

export class StageCaptions {
  readonly #options: CaptionsOptions;

  constructor(options: CaptionsOptions) {
    this.#options = options;

    useKeyPress({
      key: CAPTIONS_KEY,
      enabled: () => this.offered && this.blocked === null,
      onPress: this.toggle,
    });
  }

  get offered() {
    return this.#options.enabled();
  }

  get blocked(): CaptionsBlock | null {
    const room = this.#options.room();

    if (room.offRecord !== null) return "offRecord";

    return room.listener === "listening" ? null : "unheard";
  }

  get hint() {
    const { blocked } = this;

    return blocked === null ? null : BLOCK_HINTS[blocked](this.#options.noun());
  }

  get on() {
    return captionsPreference.on;
  }

  get shown() {
    return this.offered && this.on && this.blocked === null;
  }

  toggle = () => {
    if (!this.offered || this.blocked !== null) return;

    const on = !captionsPreference.on;

    captionsPreference.on = on;
    this.#options.onToggled?.(on);
  };
}
