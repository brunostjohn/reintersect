import type { CallMoment, RoomAwayIdentity, RoomIdentity } from "./types";
import { Array, HashSet } from "effect";
import { seatedMemberIds } from "./absent";

export interface DropSeatedNotesOptions {
  readonly moments: ReadonlyArray<CallMoment>;
  readonly present: ReadonlyArray<RoomIdentity>;
  readonly away: ReadonlyArray<RoomAwayIdentity>;
}

export const dropSeatedNotes = ({ moments, present, away }: DropSeatedNotesOptions) => {
  const seated = HashSet.fromIterable(seatedMemberIds({ away, present }));

  return Array.filter(
    moments,
    ({ kind, mentionedMemberId }) =>
      kind !== "note" || (mentionedMemberId !== null && !HashSet.has(seated, mentionedMemberId)),
  );
};
