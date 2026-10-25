import type { CallSegment, MemoryCall } from "#memory/callSelect";
import {
  formatCallTimestamp,
  groupTranscriptSegments,
  voiceDisplayNumbers,
} from "@reintersect/calls";
import { externalSpeakerName, probablyNamed, voiceNumberName } from "@reintersect/effect/calls";
import { profileName } from "@reintersect/effect/utils";
import { isProbableResolution } from "@reintersect/voice";
import { Array, HashMap, HashSet, Match, Option, Order, pipe } from "effect";
import { observedOnFor } from "#memory/observedOn";
import { safeText } from "#memory/safeText";
import { UNNAMED_MEMBER } from "#memory/scopes";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";

export { safeText };

const UNNAMED_GUEST = "Guest";

export const UNKNOWN_SPEAKER = "Unknown speaker";

export interface CallSpeaker {
  readonly participantId: string;
  readonly participantIds: ReadonlyArray<string>;
  readonly handle: string;
  readonly name: string;
  readonly memberId: string | null;
  readonly timeZone: string | undefined;
  readonly personId?: string;
}

interface CallMemberSpeaker extends CallSpeaker {
  readonly memberId: string;
}

interface CallTurnEntry {
  readonly memberId: string | null;
  readonly observedOn: string;
  readonly prioritised: boolean;
  readonly segment: { readonly id: string; readonly seq: number; readonly startMs: number };
  readonly speakerHandle: string | null;
  readonly startMs: number;
  readonly text: string;
}

export type CallTimeline = Pick<MemoryCall, "createdAt" | "startedAt" | "timelineOriginMs">;

export const timelineOrigin = (call: CallTimeline) =>
  pipe(
    Option.fromNullable(call.timelineOriginMs),
    Option.map(Number),
    Option.getOrElse(() => (call.startedAt ?? call.createdAt).getTime()),
  );

type MemoryCallParticipant = MemoryCall["participants"][number];

const speakerName = (
  { id, kind, guestName, actor, person, voiceIndex }: MemoryCallParticipant,
  voiceNumbers: ReadonlyMap<string, number>,
) => {
  const name = guestName?.trim() || UNNAMED_GUEST;

  return Match.value(kind).pipe(
    Match.when("external", () =>
      externalSpeakerName({ name, workspaceName: actor?.externalWorkspaceName ?? null }),
    ),
    Match.when(
      "voice",
      () => person?.name ?? voiceNumberName(voiceNumbers.get(id) ?? (voiceIndex ?? 0) + 1),
    ),
    Match.orElse(() => name),
  );
};

const isGuestSpeaker = ({ kind, member }: MemoryCallParticipant) =>
  kind === "guest" || kind === "external" || (kind === "voice" && member === null);

const guestKey = ({ kind, personId, id }: MemoryCallParticipant) =>
  kind === "voice" ? (personId ?? id) : id;

export const callSpeakers = (call: MemoryCall, spokeIds: HashSet.HashSet<string>) => {
  const present = call.participants.filter(
    ({ firstJoinedAt, id }) => firstJoinedAt !== null || HashSet.has(spokeIds, id),
  );
  const memberRows = Array.filterMap(present, (participant) =>
    (participant.kind === "member" || participant.kind === "voice") &&
    participant.member !== null &&
    !participant.member.deactivated
      ? Option.some({ participant, member: participant.member })
      : Option.none(),
  );
  const members = pipe(
    memberRows,
    Array.dedupeWith((left, right) => left.member.id === right.member.id),
    Array.map(
      ({ member, participant }, index): CallMemberSpeaker => ({
        participantId: participant.id,
        participantIds: Array.filterMap(memberRows, (row) =>
          Option.liftPredicate(row.participant.id, () => row.member.id === member.id),
        ),
        handle: `m${index + 1}`,
        name: profileName(member.user) || UNNAMED_MEMBER,
        memberId: member.id,
        timeZone: member.timeZone ?? undefined,
      }),
    ),
  );
  const guestRows = Array.filter(present, isGuestSpeaker);
  const voiceNumbers = voiceDisplayNumbers(call.participants);
  const guests = pipe(
    guestRows,
    Array.dedupeWith((left, right) => guestKey(left) === guestKey(right)),
    Array.map(
      (participant, index): CallSpeaker => ({
        participantId: participant.id,
        participantIds: Array.filterMap(guestRows, (row) =>
          Option.liftPredicate(row.id, () => guestKey(row) === guestKey(participant)),
        ),
        handle: `g${index + 1}`,
        name: speakerName(participant, voiceNumbers),
        memberId: null,
        timeZone: undefined,
        ...Option.match(
          Option.filter(
            Option.fromNullable(participant.personId),
            () => participant.person?.kind === "external",
          ),
          { onNone: () => ({}), onSome: (personId) => ({ personId }) },
        ),
      }),
    ),
  );

  return { guests, members };
};

interface CallTurnEntriesOptions {
  readonly call: MemoryCall;
  readonly cited: HashSet.HashSet<number>;
  readonly segments: ReadonlyArray<CallSegment>;
  readonly speakerByParticipantId: HashMap.HashMap<string, CallSpeaker>;
}

export const callTurnEntries = ({
  call,
  cited,
  segments,
  speakerByParticipantId,
}: CallTurnEntriesOptions) => {
  const originMs = timelineOrigin(call);
  const probableIds = HashSet.fromIterable(
    Array.filterMap(call.participants, ({ id, voiceResolution }) =>
      Option.liftPredicate(id, () => isProbableResolution(voiceResolution)),
    ),
  );
  const turns = groupTranscriptSegments(segments);
  const turnCited = turns.map(({ segments: spoken }) =>
    spoken.some(({ seq }) => HashSet.has(cited, seq)),
  );
  const nearCited = (index: number) =>
    [index - 1, index, index + 1].some((at) => turnCited[at] === true);

  return pipe(
    turns,
    Array.filterMap((turn, index) => {
      const first = Array.headNonEmpty(turn.segments);
      const speaker = Option.match(HashMap.get(speakerByParticipantId, turn.participantId), {
        onNone: () => ({
          handle: null,
          memberId: null,
          name: UNKNOWN_SPEAKER,
          timeZone: undefined,
        }),
        onSome: ({ handle, memberId, name, timeZone }) => ({ handle, memberId, name, timeZone }),
      });
      const spokenBy = probablyNamed(speaker.name, HashSet.has(probableIds, turn.participantId));

      return pipe(
        safeText(turn.segments.map(({ text }) => text).join(" ")),
        Option.liftPredicate((text) => text.length > 0),
        Option.map(
          (text): CallTurnEntry => ({
            memberId: speaker.memberId,
            observedOn: observedOnFor(new Date(originMs + turn.startMs), speaker.timeZone),
            prioritised: nearCited(index),
            segment: { id: first.id, seq: first.seq, startMs: first.startMs },
            speakerHandle: speaker.handle,
            startMs: turn.startMs,
            text: `${spokenBy} (${formatCallTimestamp(turn.startMs)}): ${text}`,
          }),
        ),
      );
    }),
  );
};

const byStart = Order.mapInput(Order.number, ({ startMs }: CallTurnEntry) => startMs);

export const selectTurnsWithinBudget = (entries: ReadonlyArray<CallTurnEntry>) => {
  const [remaining, prioritised] = Array.partition(entries, (entry) => entry.prioritised);
  const window = capMemoryWindow({
    budgetChars: MEMORY_WINDOW_MAX_CHARS,
    entries: [...prioritised, ...remaining],
  });

  return {
    chars: window.chars,
    entries: Array.sort(window.entries, byStart),
    truncated: window.truncated,
  };
};
