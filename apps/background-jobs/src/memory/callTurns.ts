import type { CallSegment, MemoryCall } from "#memory/callSelect";
import { scrubSecretShapes } from "@reintersect/agent-memory";
import { formatCallTimestamp, groupTranscriptSegments } from "@reintersect/calls";
import { externalSpeakerName } from "@reintersect/effect/calls";
import {
  neutralizeSystemMetadataSentinel,
  profileName,
  redactSecrets,
} from "@reintersect/effect/utils";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { observedOnFor } from "#memory/observedOn";
import { UNNAMED_MEMBER } from "#memory/scopes";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";

const UNNAMED_GUEST = "Guest";

export const UNKNOWN_SPEAKER = "Unknown speaker";

export interface CallSpeaker {
  readonly participantId: string;
  readonly handle: string;
  readonly name: string;
  readonly memberId: string | null;
  readonly timeZone: string | undefined;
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

export const safeText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();

export type CallTimeline = Pick<MemoryCall, "createdAt" | "startedAt" | "timelineOriginMs">;

export const timelineOrigin = (call: CallTimeline) =>
  pipe(
    Option.fromNullable(call.timelineOriginMs),
    Option.map(Number),
    Option.getOrElse(() => (call.startedAt ?? call.createdAt).getTime()),
  );

const speakerName = ({ kind, guestName, actor }: MemoryCall["participants"][number]) => {
  const name = guestName?.trim() || UNNAMED_GUEST;

  return kind === "external"
    ? externalSpeakerName({ name, workspaceName: actor?.externalWorkspaceName ?? null })
    : name;
};

export const callSpeakers = (call: MemoryCall, spokeIds: HashSet.HashSet<string>) => {
  const present = call.participants.filter(
    ({ firstJoinedAt, id }) => firstJoinedAt !== null || HashSet.has(spokeIds, id),
  );
  const members = pipe(
    present,
    Array.filterMap((participant) =>
      participant.kind === "member" &&
      participant.member !== null &&
      !participant.member.deactivated
        ? Option.some({ participant, member: participant.member })
        : Option.none(),
    ),
    Array.dedupeWith((left, right) => left.member.id === right.member.id),
    Array.map(
      ({ member, participant }, index): CallMemberSpeaker => ({
        participantId: participant.id,
        handle: `m${index + 1}`,
        name: profileName(member.user) || UNNAMED_MEMBER,
        memberId: member.id,
        timeZone: member.timeZone ?? undefined,
      }),
    ),
  );
  const guests = pipe(
    present,
    Array.filter(({ kind }) => kind === "guest" || kind === "external"),
    Array.map(
      (participant, index): CallSpeaker => ({
        participantId: participant.id,
        handle: `g${index + 1}`,
        name: speakerName(participant),
        memberId: null,
        timeZone: undefined,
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
            text: `${speaker.name} (${formatCallTimestamp(turn.startMs)}): ${text}`,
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
