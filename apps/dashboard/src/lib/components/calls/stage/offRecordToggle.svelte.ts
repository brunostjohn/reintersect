import type { CallNoun } from "$lib/components/calls/callNoun.svelte";
import type { CallRoomView } from "$lib/components/calls/room/types";
import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";

export class OffRecordToggle {
  readonly #room: () => Pick<CallRoomView, "offRecord" | "setOffRecord">;
  readonly #noun: () => CallNoun;
  #pending = $state(false);

  constructor(room: () => Pick<CallRoomView, "offRecord" | "setOffRecord">, noun: () => CallNoun) {
    this.#room = room;
    this.#noun = noun;
  }

  get off() {
    return this.#room().offRecord !== null;
  }

  get pending() {
    return this.#pending;
  }

  toggle = async () => {
    if (this.#pending) return;

    const offRecord = !this.off;

    this.#pending = true;

    try {
      await this.#room().setOffRecord(offRecord);
    } catch {
      const noun = this.#noun();

      toast.error(
        offRecord
          ? m.calls_stage_off_record_failed({ noun })
          : m.calls_stage_on_record_failed({ noun }),
      );
    } finally {
      this.#pending = false;
    }
  };
}
