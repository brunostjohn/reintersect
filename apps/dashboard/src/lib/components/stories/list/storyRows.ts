import type { StoryPhase } from "@reintersect/effect/schema";
import type { StoryChipRow, StoryFaceUser, StoryOutsidePerson, StoryRowFace } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe, String } from "effect";

const STORY_ROW_FACE_LIMIT = 3;

interface GroupedRow {
  readonly phaseRank: number;
}

export const storyGroupStarts = (row: GroupedRow, previous: GroupedRow | null | undefined) =>
  previous !== null && (previous === undefined || previous.phaseRank !== row.phaseRank);

export const storyRowFaces = (participantMemberIds: ReadonlyArray<string>, viewerId: string) =>
  Array.filter(Array.dedupe(participantMemberIds), (memberId) => memberId !== viewerId);

const storyRowShownFaces = (participantMemberIds: ReadonlyArray<string>, viewerId: string) =>
  Array.take(storyRowFaces(participantMemberIds, viewerId), STORY_ROW_FACE_LIMIT);

type OutsideRow = Pick<StoryChipRow, "phase" | "waitingOnPersonIds" | "waitingOnProbablePersonIds">;

export const storyOutsidePersonIds = ({ phase, waitingOnPersonIds }: OutsideRow) =>
  phase === "waiting" ? Array.dedupe(waitingOnPersonIds) : [];

interface StoryOutsidePeopleOptions {
  readonly row: OutsideRow;
  readonly nameOf: (personId: string) => Option.Option<string>;
}

export const storyOutsidePeople = ({ row, nameOf }: StoryOutsidePeopleOptions) =>
  Array.filterMap(storyOutsidePersonIds(row), (personId) =>
    Option.map(
      nameOf(personId),
      (name): StoryOutsidePerson => ({
        personId,
        name,
        probable: Array.contains(row.waitingOnProbablePersonIds, personId),
      }),
    ),
  );

interface StoryRowFaceViewOptions {
  readonly participantMemberIds: ReadonlyArray<string>;
  readonly outside: ReadonlyArray<StoryOutsidePerson>;
  readonly viewerId: string;
  readonly faceUserOf: (memberId: string) => StoryFaceUser | undefined;
}

export const storyRowFaceView = ({
  participantMemberIds,
  outside,
  viewerId,
  faceUserOf,
}: StoryRowFaceViewOptions) => {
  const members = storyRowShownFaces(participantMemberIds, viewerId);
  const shownOutside = Array.take(outside, STORY_ROW_FACE_LIMIT - members.length);

  return {
    shown: [
      ...Array.map(
        members,
        (memberId): StoryRowFace => ({ kind: "member", memberId, user: faceUserOf(memberId) }),
      ),
      ...Array.map(
        shownOutside,
        ({ personId, name }): StoryRowFace => ({ kind: "outside", personId, name }),
      ),
    ],
    count: storyRowFaces(participantMemberIds, viewerId).length + outside.length,
  };
};

type WaitingRow = Pick<StoryChipRow, "phase" | "waitingOnMemberIds">;

export const storyWaitingPersonId = (
  { phase, waitingOnMemberIds }: WaitingRow,
  viewerId: string,
) =>
  phase === "waiting" && !Array.contains(waitingOnMemberIds, viewerId)
    ? Array.head(waitingOnMemberIds)
    : Option.none<string>();

interface ReadRow extends WaitingRow, OutsideRow {
  readonly participantMemberIds: ReadonlyArray<string>;
}

const rowPersonIds = (row: ReadRow, viewerId: string) => [
  ...Option.toArray(storyWaitingPersonId(row, viewerId)),
  ...storyRowShownFaces(row.participantMemberIds, viewerId),
];

export const storyRowPersonIds = (rows: ReadonlyArray<ReadRow>, viewerId: string) =>
  Array.dedupe(Array.flatMap(rows, (row) => rowPersonIds(row, viewerId)));

export const storyRowOutsideIds = (rows: ReadonlyArray<OutsideRow>) =>
  Array.dedupe(Array.flatMap(rows, storyOutsidePersonIds));

interface StoryRowSettledOptions {
  readonly row: ReadRow;
  readonly viewerId: string;
  readonly settled: (memberId: string) => boolean;
  readonly outsideSettled: (personId: string) => boolean;
}

export const storyRowSettled = ({
  row,
  viewerId,
  settled,
  outsideSettled,
}: StoryRowSettledOptions) =>
  Array.every(rowPersonIds(row, viewerId), settled) &&
  Array.every(storyOutsidePersonIds(row), outsideSettled);

interface StoryChipViewOptions {
  readonly row: Omit<StoryChipRow, "id">;
  readonly viewerId: string;
  readonly firstName: Option.Option<string>;
  readonly outside: ReadonlyArray<StoryOutsidePerson>;
}

export const storyChipView = ({ row, viewerId, firstName, outside }: StoryChipViewOptions) => ({
  phase: row.phase,
  waitingOnMemberIds: row.waitingOnMemberIds,
  waitingOnLabel: row.waitingOnLabel,
  personSet: row.phaseSource === "person",
  personId: storyWaitingPersonId(row, viewerId),
  firstName,
  outside,
});

const phaseLabel = (phase: StoryPhase) => m.circle_chat_status_phase({ phase });

interface StoryWaitingOptions {
  readonly waitingOnMemberIds: ReadonlyArray<string>;
  readonly waitingOnLabel: string | null;
  readonly viewerId: string;
  readonly firstName: Option.Option<string>;
  readonly outside: ReadonlyArray<StoryOutsidePerson>;
}

interface StoryPhaseLabelOptions extends StoryWaitingOptions {
  readonly phase: StoryPhase;
}

type WaitingLead =
  | { readonly kind: "viewer"; readonly others: number }
  | { readonly kind: "member"; readonly name: string; readonly others: number }
  | { readonly kind: "written"; readonly label: string }
  | { readonly kind: "outside"; readonly person: StoryOutsidePerson; readonly others: number }
  | { readonly kind: "nobody" };

const writtenLabel = (waitingOnLabel: string | null) =>
  pipe(
    Option.fromNullable(waitingOnLabel),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );

const outsideLead = (outside: ReadonlyArray<StoryOutsidePerson>, others: number): WaitingLead =>
  Option.match(Array.head(outside), {
    onNone: () => ({ kind: "nobody" }),
    onSome: (person) => ({ kind: "outside", person, others }),
  });

const waitingLead = ({
  waitingOnMemberIds,
  waitingOnLabel,
  viewerId,
  firstName,
  outside,
}: StoryWaitingOptions): WaitingLead => {
  const others = waitingOnMemberIds.length + outside.length - 1;

  if (Array.contains(waitingOnMemberIds, viewerId)) return { kind: "viewer", others };
  if (Option.isSome(firstName)) return { kind: "member", name: firstName.value, others };

  return Option.match(writtenLabel(waitingOnLabel), {
    onSome: (label): WaitingLead => ({ kind: "written", label }),
    onNone: () => outsideLead(outside, others),
  });
};

const waitingOnName = (name: string, others: number) =>
  others > 0
    ? m.circle_chat_status_waiting_on_group({ name, count: others })
    : m.circle_chat_status_waiting_on({ name });

export const storyPhaseLabel = ({ phase, ...waiting }: StoryPhaseLabelOptions) => {
  if (phase !== "waiting") return phaseLabel(phase);

  return Match.value(waitingLead(waiting)).pipe(
    Match.discriminatorsExhaustive("kind")({
      viewer: ({ others }) =>
        others === 0
          ? m.circle_chat_status_waiting_on_you()
          : m.circle_chat_status_waiting_on_you_group({ count: others }),
      member: ({ name, others }) => waitingOnName(name, others),
      written: ({ label }) => m.circle_chat_status_waiting_on({ name: label }),
      outside: ({ person, others }) => waitingOnName(person.name, others),
      nobody: () => phaseLabel(phase),
    }),
  );
};

export const storyOutsideLead = ({ phase, ...waiting }: StoryPhaseLabelOptions) => {
  if (phase !== "waiting") return Option.none<StoryOutsidePerson>();

  const lead = waitingLead(waiting);

  return lead.kind === "outside" ? Option.some(lead.person) : Option.none<StoryOutsidePerson>();
};
