import type { MemberPresenceSource } from "@reintersect/zero/helpers";
import type { MemberPresenceRow } from "./types";
import { memberPresence } from "@reintersect/zero/helpers";
import { Array } from "effect";

interface MemberStatusRow extends MemberPresenceSource {
  readonly id: string;
  readonly dndCallsRing: boolean;
}

const presenceRowOf = (row: MemberStatusRow): MemberPresenceRow => {
  const presence = memberPresence(row);

  return {
    id: row.id,
    dndCallsRing: row.dndCallsRing,
    presenceOverride: presence.presenceOverride,
    presenceOverrideUntil: presence.presenceOverrideUntil,
    customStatusEmoji: presence.customStatusEmoji,
    customStatusText: presence.customStatusText,
    customStatusUntil: presence.customStatusUntil,
    inCallSince: presence.inCallSince,
  };
};

export const presenceRowsOf = (rows: ReadonlyArray<MemberStatusRow>) =>
  Array.map(rows, presenceRowOf);
