import type { ConnectCallMirrorPerson } from "@reintersect/database/browser";
import type { RecapCall, RecapPersonKind } from "@reintersect/recap-svelte";
import type { CallMirrorRecord } from "$lib/components/calls/callMirror";
import { Array, Option } from "effect";
import {
  mirrorPeople,
  mirrorPersonName,
  mirrorProbableRefs,
  mirrorSummary,
} from "$lib/components/calls/callMirror";
import { callSubtitle, callTitle } from "$lib/components/calls/callRecord";
import { parseCallIdentity } from "$lib/components/calls/room/participantView";
import { recapStatus } from "./recapModel";

type RecapMirror = Pick<
  CallMirrorRecord,
  | "status"
  | "processingStatus"
  | "recapDeletedAt"
  | "title"
  | "startedAt"
  | "durationSeconds"
  | "degraded"
  | "degradedGapMinutes"
  | "summary"
  | "people"
>;

export interface RecapFromMirrorOptions {
  readonly mirror: RecapMirror;
  readonly conversationTitle: string;
  readonly memberId: string | undefined;
}

const hostSide = ({ identity }: ConnectCallMirrorPerson): RecapPersonKind =>
  identity !== null && parseCallIdentity(identity).kind === "member" ? "member" : "guest";

const isViewer = (person: ConnectCallMirrorPerson, memberId: string | undefined) =>
  memberId !== undefined && person.kind === "local" && person.actorId === memberId;

export const recapFromMirror = ({
  mirror,
  conversationTitle,
  memberId,
}: RecapFromMirrorOptions) => {
  const people = mirrorPeople(mirror);
  const summary = mirrorSummary(mirror);

  return {
    title: callTitle(mirror, conversationTitle),
    subtitle: callSubtitle(mirror, conversationTitle) ?? null,
    startedAt: mirror.startedAt,
    durationSeconds: mirror.durationSeconds,
    status: recapStatus(mirror),
    degraded: mirror.degraded && mirror.recapDeletedAt === null,
    degradedGapMinutes: mirror.degradedGapMinutes,
    summary,
    people: Array.map(people, (person) => ({
      id: person.key,
      name: mirrorPersonName(person),
      kind: hostSide(person),
      memberId: null,
      image: person.avatarUrl,
      imageSrcset: undefined,
      joined: person.joined,
      handle: person.handle,
    })),
    viewerParticipantIds: Array.filterMap(people, (person) =>
      isViewer(person, memberId) ? Option.some(person.key) : Option.none(),
    ),
    probableRefs: mirrorProbableRefs(people, summary),
  } satisfies RecapCall;
};
