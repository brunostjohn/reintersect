import type { ProbableParticipant } from "@reintersect/calls";
import type { CallMirrorRecord, MirrorPerson } from "@/components/calls/callMirror";
import type { CallSummary } from "@/components/calls/callSummary";
import type { RecapStatus } from "@/components/calls/recap/useRecapCall";
import type { CallPerson } from "@/components/calls/types";
import { summaryItemProbable } from "@reintersect/calls";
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

const probableParticipant = ({ key, probable }: MirrorPerson): ProbableParticipant => ({
  id: key,
  kind: probable ? "voice" : "guest",
  voiceResolution: probable ? "auto" : null,
});

const probableStepKeys = (people: readonly MirrorPerson[], summary: CallSummary | null) => {
  const handles = new Map(
    Array.filterMap(people, ({ key, handle }) =>
      Option.map(Option.fromNullable(handle), (owned) => [key, owned] as const),
    ),
  );
  const participants = Array.map(people, probableParticipant);

  return new Set(
    Array.filterMap(summary?.nextSteps ?? [], ({ owner }, index) =>
      Option.liftPredicate(`n:${index}`, () =>
        summaryItemProbable({
          handle: owner,
          segmentSeqs: [],
          handles,
          participants,
          segments: [],
        }),
      ),
    ),
  );
};

export const mirrorRecap = (mirror: MirrorRecapInput) => {
  const people = mirrorPeople(mirror);
  const status = mirrorRecapStatus(mirror);
  const summary = status === "ready" ? decodeCallSummary(mirror.summary) : null;

  return {
    status,
    summary,
    probable: probableStepKeys(people, summary),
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
