import type { OnTheRecord } from "./onTheRecord.svelte";
import { on } from "svelte/events";
import { isEditable } from "./keyHold.svelte";
import { useKeyPress } from "./keyPress.svelte";

const RECORD_KEY = "q";

const TRIM_STEPS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

const onlyShift = (event: KeyboardEvent) =>
  event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;

export const useRecordKey = (record: OnTheRecord) => {
  useKeyPress({
    key: RECORD_KEY,
    enabled: () => record.available,
    onPress: () => record.toggle("key"),
  });

  $effect(() => {
    if (!record.open) return;

    return on(window, "keydown", (event) => {
      if (event.defaultPrevented || isEditable(event.target)) return;

      const step = TRIM_STEPS[event.key];

      if (event.key === "Escape") {
        event.preventDefault();
        record.close();
      } else if (step !== undefined && onlyShift(event)) {
        event.preventDefault();
        record.step("end", step);
      }
    });
  });
};
