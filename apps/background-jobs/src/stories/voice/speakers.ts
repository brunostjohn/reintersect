import type { Prisma } from "@reintersect/database";
import type { StoryEvidenceSpeaker, StorySpeakerCreditFact } from "./types.ts";
import { voiceDisplayNumbers } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { externalSpeakerName, probablyNamed, voiceNumberName } from "@reintersect/effect/calls";
import { userDisplayName } from "@reintersect/effect/utils";
import { isNamedResolution, isProbableResolution } from "@reintersect/voice";
import { Array, DateTime, HashMap, Match, Option, pipe, String } from "effect";

export const CALL_SPEAKER_SELECT = {
  id: true,
  kind: true,
  guestName: true,
  memberId: true,
  personId: true,
  deviceParticipantId: true,
  voiceIndex: true,
  voiceResolution: true,
  voiceLabeledAt: true,
  firstJoinedAt: true,
  createdAt: true,
  actor: { select: { externalWorkspaceName: true } },
  person: { select: { name: true, memberId: true, mergedIntoId: true } },
  member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
} satisfies Prisma.CallParticipantSelect;

export type CallSpeakerRow = Prisma.CallParticipantGetPayload<{
  select: typeof CALL_SPEAKER_SELECT;
}>;

const NOT_LABELED = Option.none<DateTime.Utc>();

const guestNameOf = ({ guestName }: CallSpeakerRow) =>
  guestName?.trim() || m.calls_recap_guest_fallback_name();

const namedSpeaker = (row: CallSpeakerRow, name: string) =>
  ({
    name,
    personId: row.personId,
    credit: "named",
    labeledAt: NOT_LABELED,
  }) satisfies StoryEvidenceSpeaker;

export const speakerMemberId = ({ memberId, person }: CallSpeakerRow) =>
  Option.fromNullable(memberId ?? person?.memberId ?? null);

const voiceNameOf = ({ member, person }: CallSpeakerRow) =>
  Option.orElse(
    Option.map(Option.fromNullable(member), ({ user }) => userDisplayName(user)),
    () => Option.filter(Option.fromNullable(person?.name), String.isNonEmpty),
  );

const unnamedVoiceName = (row: CallSpeakerRow, voiceNumbers: ReadonlyMap<string, number>) =>
  voiceNumberName(voiceNumbers.get(row.id) ?? (row.voiceIndex ?? 0) + 1);

const voiceSpeaker = (row: CallSpeakerRow, voiceNumbers: ReadonlyMap<string, number>) =>
  pipe(
    Option.liftPredicate(row, ({ voiceResolution }) => isNamedResolution(voiceResolution)),
    Option.flatMap(voiceNameOf),
    Option.match({
      onNone: () =>
        ({
          name: unnamedVoiceName(row, voiceNumbers),
          personId: null,
          credit: "unknown",
          labeledAt: NOT_LABELED,
        }) satisfies StoryEvidenceSpeaker,
      onSome: (name) =>
        ({
          name,
          personId: row.personId,
          credit: isProbableResolution(row.voiceResolution) ? "probable" : "named",
          labeledAt: Option.map(Option.fromNullable(row.voiceLabeledAt), DateTime.unsafeFromDate),
        }) satisfies StoryEvidenceSpeaker,
    }),
  );

const callSpeaker = (row: CallSpeakerRow, voiceNumbers: ReadonlyMap<string, number>) =>
  Match.value(row.kind).pipe(
    Match.when("member", () =>
      Option.some<StoryEvidenceSpeaker>(namedSpeaker(row, userDisplayName(row.member?.user))),
    ),
    Match.when("guest", () =>
      Option.some<StoryEvidenceSpeaker>(namedSpeaker(row, guestNameOf(row))),
    ),
    Match.when("external", () =>
      Option.some<StoryEvidenceSpeaker>(
        namedSpeaker(
          row,
          externalSpeakerName({
            name: guestNameOf(row),
            workspaceName: row.actor?.externalWorkspaceName ?? null,
          }),
        ),
      ),
    ),
    Match.when("voice", () => Option.some<StoryEvidenceSpeaker>(voiceSpeaker(row, voiceNumbers))),
    Match.when("agent", () => Option.none<StoryEvidenceSpeaker>()),
    Match.exhaustive,
  );

export const callSpeakersOf = (participants: ReadonlyArray<CallSpeakerRow>) => {
  const voiceNumbers = voiceDisplayNumbers(participants);

  return HashMap.fromIterable(
    Array.filterMap(participants, (row) =>
      Option.map(callSpeaker(row, voiceNumbers), (speaker) => [row.id, speaker] as const),
    ),
  );
};

export const participantCreditNames = (participants: ReadonlyArray<CallSpeakerRow>) => {
  const voiceNumbers = voiceDisplayNumbers(participants);
  const speakers = callSpeakersOf(participants);

  return new Map(
    Array.filterMap(participants, (row) =>
      row.kind === "voice"
        ? Option.some([row.id, unnamedVoiceName(row, voiceNumbers)] as const)
        : Option.map(HashMap.get(speakers, row.id), ({ name }) => [row.id, name] as const),
    ),
  );
};

export const provenanceSpeakerKind = (row: CallSpeakerRow) =>
  Match.value(row.kind).pipe(
    Match.when("external", () => "guest" as const),
    Match.when("voice", () =>
      Option.isSome(speakerMemberId(row)) ? ("member" as const) : ("guest" as const),
    ),
    Match.orElse((kind) => kind),
  );

export const speakerLabel = ({ name, credit }: StoryEvidenceSpeaker) =>
  probablyNamed(name, credit === "probable");

export const citationAuthor = ({ name, credit }: StoryEvidenceSpeaker) =>
  credit === "probable" ? m.calls_recap_voice_probably({ name }) : name;

export const speakerCreditFact = ({ name, credit }: StoryEvidenceSpeaker) =>
  ({ name, probable: credit === "probable" }) satisfies StorySpeakerCreditFact;

export const distinctSpeakers = (speakers: ReadonlyArray<StoryEvidenceSpeaker>) =>
  pipe(
    speakers,
    Array.dedupeWith((left, right) => left.name === right.name && left.credit === right.credit),
  );
