import type { CallMirrorRecord } from "@/components/calls/callMirror";
import type { RecapStatus } from "@/components/calls/recap/useRecapCall";
import type { CallPerson } from "@/components/calls/types";
import { Array, Option } from "effect";
import {
  joinedMirrorPeople,
  mirrorPeople,
  toMirrorCallPerson,
} from "@/components/calls/callMirror";
import { decodeCallSummary } from "@/components/calls/callSummary";

type MirrorRecapInput = Pick<
  CallMirrorRecord,
  | "status"
  | "processingStatus"
  | "recapDeletedAt"
  | "people"
  | "summary"
  | "startedAt"
  | "durationSeconds"
  | "degraded"
  | "degradedGapMinutes"
>;

export const mirrorRecapStatus = ({
  status,
  processingStatus,
  recapDeletedAt,
}: Pick<MirrorRecapInput, "status" | "processingStatus" | "recapDeletedAt">): RecapStatus => {
  if (status !== "ended") return "open";
  if (recapDeletedAt !== null) return "deleted";
  if (processingStatus === "pending") return "transcribing";

  return processingStatus;
};

export const mirrorRecap = (mirror: MirrorRecapInput) => {
  const people = mirrorPeople(mirror);
  const status = mirrorRecapStatus(mirror);

  return {
    status,
    summary: status === "ready" ? decodeCallSummary(mirror.summary) : null,
    handles: new Map(
      Array.filterMap(people, (person) =>
        Option.map(Option.fromNullable(person.handle), (handle): readonly [string, CallPerson] => [
          handle,
          toMirrorCallPerson(person),
        ]),
      ),
    ),
    facts: {
      startedAt: mirror.startedAt,
      durationSeconds: mirror.durationSeconds,
      degradedGapMinutes:
        mirror.degraded && mirror.recapDeletedAt === null ? mirror.degradedGapMinutes : null,
      people: joinedMirrorPeople(people).map(toMirrorCallPerson),
    },
  };
};
