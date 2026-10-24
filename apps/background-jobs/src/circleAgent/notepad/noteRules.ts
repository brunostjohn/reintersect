import type { CircleAgentNoteAudience } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import {
  CIRCLE_NOTE_ACTIVE_CAP,
  NOTE_TEXT_MAX_LENGTH,
  WORKSPACE_NOTE_ACTIVE_CAP,
} from "@reintersect/effect/schema";
import { Duration, Effect, Either, Option } from "effect";
import { memberTimeZone, parseLocalTime } from "#circleAgent/localTime";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import { activeNoteWhere, anchorCircleWhere, noteAudienceWhere } from "./audience";
import { CircleAgentNotepadTurn } from "./types";

export const NOTE_LIMIT_MESSAGE = `You may change your notepad up to ${MAX_CIRCLE_WRITES.note} times per turn, and this turn already has, so nothing changed.`;

export const NOTE_FAILED_MESSAGE =
  "The notepad could not be changed because of an internal error. Say plainly that nothing was saved.";

export const UNREADABLE_UNTIL_MESSAGE =
  "until could not be read. Pass a local date like 2026-10-30 or a local date and time like 2026-10-30T17:00.";

export const PAST_UNTIL_MESSAGE =
  "That until time has already passed. Pass a time in the future or leave until out.";

export const NOTE_NOT_FOUND_MESSAGE =
  "That note isn't in the notepad you can see here, so nothing changed. Use an id from <notes>.";

export const NOTE_ALREADY_DONE_MESSAGE =
  "That note is already done, so nothing changed. Write a new note if it matters again.";

export const NOTE_CHANGE_EMPTY_MESSAGE = "Pass text, until or both to change a note.";

export const CIRCLE_NOTE_CAP_MESSAGE = `This circle already has ${CIRCLE_NOTE_ACTIVE_CAP} active notes. Mark one done with NoteDone before writing another.`;

export const WORKSPACE_NOTE_CAP_MESSAGE = `The workspace already has ${WORKSPACE_NOTE_ACTIVE_CAP} active workspace notes. Mark one done with NoteDone before writing another.`;

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;

const END_OF_DAY = "T23:59";

const LAST_MINUTE = Duration.toMillis(Duration.minutes(1));

export const NOTE_TEXT_DESCRIPTION = `The note itself, one or two plain sentences of at most ${NOTE_TEXT_MAX_LENGTH} characters. Name the people and things it's about so it still makes sense later.`;

export const UNTIL_DESCRIPTION =
  "When the note stops mattering, as a local date like 2026-10-30 or a local date and time like 2026-10-30T17:00 in the asker's time zone. A date keeps the note through the end of that day. Leave it out to keep the note until it's marked done.";

interface NoteExpiryOptions {
  readonly until: string;
  readonly timeZone: string | null;
  readonly now: number;
}

export const noteExpiry = ({ until, timeZone, now }: NoteExpiryOptions) => {
  const trimmed = until.trim();
  const wholeDay = LOCAL_DATE.test(trimmed);
  const parsed = parseLocalTime(
    wholeDay ? `${trimmed}${END_OF_DAY}` : trimmed,
    memberTimeZone(timeZone),
  );

  return Option.match(parsed, {
    onNone: () => Either.left(UNREADABLE_UNTIL_MESSAGE),
    onSome: (instant) => {
      const expiresAt = wholeDay ? new Date(instant.getTime() + LAST_MINUTE) : instant;

      if (expiresAt.getTime() <= now) return Either.left(PAST_UNTIL_MESSAGE);

      return Either.right(expiresAt);
    },
  });
};

interface OptionalNoteExpiryOptions extends Omit<NoteExpiryOptions, "until"> {
  readonly until: string | undefined;
}

export const optionalNoteExpiry = ({ until, ...options }: OptionalNoteExpiryOptions) =>
  Option.match(Option.fromNullable(until), {
    onNone: () => Either.right(Option.none<Date>()),
    onSome: (value) => Either.map(noteExpiry({ ...options, until: value }), Option.some),
  });

const NOTE_CAPS = {
  circle: { limit: CIRCLE_NOTE_ACTIVE_CAP, message: CIRCLE_NOTE_CAP_MESSAGE },
  workspace: { limit: WORKSPACE_NOTE_ACTIVE_CAP, message: WORKSPACE_NOTE_CAP_MESSAGE },
} as const;

interface NoteCapRefusalOptions {
  readonly audience: CircleAgentNoteAudience;
  readonly now: number;
}

export const noteCapRefusal = Effect.fn("circleAgent.notepad.noteCapRefusal")(function* ({
  audience,
  now,
}: NoteCapRefusalOptions) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const scope =
    audience === "circle" ? { teamId: turn.circleId } : { organizationId: turn.organizationId };
  const count = yield* db.circleAgentNote.count({
    where: { AND: [activeNoteWhere(new Date(now)), { audience, ...scope }] },
  });
  const { limit, message } = NOTE_CAPS[audience];

  return Option.liftPredicate(message, () => count >= limit);
});

export const findTurnNote = Effect.fn("circleAgent.notepad.findTurnNote")(function* (
  noteId: string,
) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const note = yield* db.circleAgentNote.findFirst({
    where: { id: noteId, ...noteAudienceWhere(turn) },
    select: { id: true, kind: true, audience: true, status: true },
  });

  return Option.fromNullable(note);
});

export const anchorCircleAllowed = Effect.fn("circleAgent.notepad.anchorCircleAllowed")(function* (
  circleId: string,
) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const count = yield* db.team.count({
    where: { AND: [{ id: circleId }, anchorCircleWhere(turn)] },
  });

  return count > 0;
});

export const anchorPostAllowed = Effect.fn("circleAgent.notepad.anchorPostAllowed")(function* (
  postId: string,
) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const count = yield* db.teamMessageBoardPost.count({
    where: { id: postId, team: anchorCircleWhere(turn) },
  });

  return count > 0;
});

export const activeMember = Effect.fn("circleAgent.notepad.activeMember")(function* (
  memberId: string,
) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const count = yield* db.member.count({
    where: { id: memberId, organizationId: turn.organizationId, deactivated: false },
  });

  return count > 0;
});
