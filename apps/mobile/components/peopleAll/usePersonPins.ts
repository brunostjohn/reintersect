import type { PersonSignal } from "./personSignals";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { PERSON_PIN_LIMIT } from "@reintersect/zero/mutations";
import { Array, Option } from "effect";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";

export const usePersonPins = (signals: ReadonlyArray<PersonSignal>) => {
  const z = useZero();
  const pinnedIds = Array.filterMap(signals, ({ personId, pinPosition }) =>
    pinPosition === null ? Option.none() : Option.some(personId),
  );

  const pin = (personId: string) =>
    runReportedMutation(
      () => z.mutate(mutators.personPin.pin({ id: createId(), personId, position: "" })),
      m.people_pin_failed(),
    );

  const unpin = (personId: string) =>
    runReportedMutation(
      () => z.mutate(mutators.personPin.unpin({ personId })),
      m.people_unpin_failed(),
    );

  return {
    full: pinnedIds.length >= PERSON_PIN_LIMIT,
    isPinned: (personId: string) => Array.contains(pinnedIds, personId),
    pin,
    unpin,
  };
};

export type PersonPins = ReturnType<typeof usePersonPins>;
