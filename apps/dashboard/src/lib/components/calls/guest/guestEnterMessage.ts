import type { GuestEnterFailure } from "./guestSession.svelte";
import { m } from "@reintersect/copy/messages";

const CALL_FULL = m.calls_not_joinable_full({ noun: "meeting" });

const LINK_DEAD = m.calls_guest_link_dead();

const NOT_JOINABLE: Partial<Record<string, string>> = {
  full: CALL_FULL,
  guestsFull: CALL_FULL,
  cancelled: LINK_DEAD,
  ended: LINK_DEAD,
};

const FALLBACK = m.calls_join_failed({ noun: "meeting" });

export const guestEnterMessage = (failure: GuestEnterFailure | null) => {
  switch (failure?.kind) {
    case "nameInvalid":
      return failure.reason === "taken" ? m.calls_guest_name_taken() : m.calls_guest_name_invalid();
    case "linkInvalid":
      return LINK_DEAD;
    case "notJoinable":
      return NOT_JOINABLE[failure.reason ?? ""] ?? FALLBACK;
    default:
      return FALLBACK;
  }
};
