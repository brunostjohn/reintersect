import type { CallRoomView } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";

export class OffRecordToggle {
  readonly #room: () => Pick<CallRoomView, "offRecord" | "setOffRecord">;
  #pending = $state(false);

  constructor(room: () => Pick<CallRoomView, "offRecord" | "setOffRecord">) {
    this.#room = room;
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
      toast.error(offRecord ? m.calls_stage_off_record_failed() : m.calls_stage_on_record_failed());
    } finally {
      this.#pending = false;
    }
  };
}
