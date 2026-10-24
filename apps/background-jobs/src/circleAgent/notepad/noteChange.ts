import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import { NoteTextSchema } from "@reintersect/effect/schema";
import { Clock, Effect, Either, identity, Option, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import {
  findTurnNote,
  NOTE_ALREADY_DONE_MESSAGE,
  NOTE_CHANGE_EMPTY_MESSAGE,
  NOTE_FAILED_MESSAGE,
  NOTE_LIMIT_MESSAGE,
  NOTE_NOT_FOUND_MESSAGE,
  NOTE_TEXT_DESCRIPTION,
  optionalNoteExpiry,
  UNTIL_DESCRIPTION,
} from "./noteRules";
import { noteChangeRefusal, noteRewriteRefusal } from "./policy";
import { ledgerWrite, refused } from "./toolFlow";
import { CircleAgentNotepadTurn, NOTEPAD_MATERIAL_TAGS } from "./types";

const NOTE_ID_DESCRIPTION = `The id of the note, from <${NOTEPAD_MATERIAL_TAGS.notes}> or <${NOTEPAD_MATERIAL_TAGS.instructions}>.`;

export const NoteUpdate = Tool.make("NoteUpdate", {
  description:
    "Change a note in your notepad: rewrite its text, change when it stops mattering, or both. Use it when what you noted has moved on, such as a new owner or a new date. It counts toward your notepad changes for this turn. Change an instruction only when a person asks you to.",
  parameters: {
    noteId: Schema.String.annotations({ description: NOTE_ID_DESCRIPTION }),
    text: Schema.optional(NoteTextSchema).annotations({
      description: `${NOTE_TEXT_DESCRIPTION} Leave it out to keep the current text.`,
    }),
    until: Schema.optional(Schema.String).annotations({ description: UNTIL_DESCRIPTION }),
  },
  success: Schema.Struct({
    updated: Schema.Literal(true).annotations({ description: "The note is changed." }),
    noteId: Schema.String.annotations({ description: "The changed note's id." }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [PrismaService, CircleAgentNotepadTurn, CircleAgentWriteLedger],
})
  .annotate(Tool.Title, "Update a note")
  .annotate(InvocationStatus, { invoking: "Updating a note", invoked: "Updated a note" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const NoteDone = Tool.make("NoteDone", {
  description:
    "Mark a note in your notepad done once it no longer needs attention, such as a thread you were watching that got settled or a hunch you checked. Done notes stay visible for a while and then go away. It counts toward your notepad changes for this turn. Mark an instruction done only when a person asks you to.",
  parameters: {
    noteId: Schema.String.annotations({ description: NOTE_ID_DESCRIPTION }),
  },
  success: Schema.Struct({
    done: Schema.Literal(true).annotations({ description: "The note is marked done." }),
    noteId: Schema.String.annotations({ description: "The note's id." }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [PrismaService, CircleAgentNotepadTurn, CircleAgentWriteLedger],
})
  .annotate(Tool.Title, "Mark a note done")
  .annotate(InvocationStatus, { invoking: "Marking a note done", invoked: "Marked a note done" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const checkChangeableNote = Effect.fn("circleAgent.notepad.checkChangeableNote")(function* (
  noteId: string,
) {
  const turn = yield* CircleAgentNotepadTurn;

  const found = yield* findTurnNote(noteId);

  if (Option.isNone(found)) return Either.left(NOTE_NOT_FOUND_MESSAGE);
  if (found.value.status === "done") return Either.left(NOTE_ALREADY_DONE_MESSAGE);

  return Option.match(noteChangeRefusal({ kind: found.value.kind, trigger: turn.trigger }), {
    onSome: (message) => Either.left(message),
    onNone: () => Either.right(found.value),
  });
});

interface UpdatePlan {
  readonly noteId: string;
  readonly text: Option.Option<string>;
  readonly expiresAt: Option.Option<Date>;
}

interface CheckNoteUpdateOptions {
  readonly params: Tool.Parameters<typeof NoteUpdate>;
  readonly now: number;
}

const checkNoteUpdate = Effect.fn("circleAgent.notepad.checkNoteUpdate")(function* ({
  params,
  now,
}: CheckNoteUpdateOptions) {
  const turn = yield* CircleAgentNotepadTurn;

  const text = Option.fromNullable(params.text);

  if (Option.isNone(text) && params.until === undefined) {
    return Either.left(NOTE_CHANGE_EMPTY_MESSAGE);
  }

  const expiry = optionalNoteExpiry({ until: params.until, timeZone: turn.timeZone, now });

  if (Either.isLeft(expiry)) return Either.left(expiry.left);

  const note = yield* checkChangeableNote(params.noteId);

  if (Either.isLeft(note)) return Either.left(note.left);

  const rewrite = noteRewriteRefusal({
    audience: note.right.audience,
    rewritesText: Option.isSome(text),
    turn,
  });

  if (Option.isSome(rewrite)) return Either.left(rewrite.value);

  return Either.right<UpdatePlan>({ noteId: note.right.id, text, expiresAt: expiry.right });
});

interface ApplyNoteUpdateOptions {
  readonly plan: UpdatePlan;
  readonly now: number;
}

const applyNoteUpdate = Effect.fn("circleAgent.notepad.applyNoteUpdate")(function* ({
  plan,
  now,
}: ApplyNoteUpdateOptions) {
  const db = yield* PrismaService;

  const rewritten = Option.match(plan.text, {
    onNone: () => ({}),
    onSome: (text) => ({
      text,
      authorKind: "agent" as const,
      authorMemberId: null,
      editedAt: new Date(now),
    }),
  });

  yield* db.circleAgentNote.update({
    where: { id: plan.noteId },
    data: { ...rewritten, expiresAt: Option.getOrUndefined(plan.expiresAt) },
    select: { id: true },
  });

  return plan.noteId;
});

interface MarkNoteDoneOptions {
  readonly noteId: string;
  readonly now: number;
}

const markNoteDone = Effect.fn("circleAgent.notepad.markNoteDone")(function* ({
  noteId,
  now,
}: MarkNoteDoneOptions) {
  const db = yield* PrismaService;

  yield* db.circleAgentNote.updateMany({
    where: { id: noteId, status: "active" },
    data: { status: "done", doneAt: new Date(now) },
  });

  return noteId;
});

export const NoteUpdateLive = Effect.fn("circleAgent.NoteUpdateLive")(function* (
  params: Tool.Parameters<typeof NoteUpdate>,
): EffectToolFn<typeof NoteUpdate> {
  const now = yield* Clock.currentTimeMillis;

  const checked = yield* withSafeToolFailure(checkNoteUpdate({ params, now }));

  if (Either.isLeft(checked)) return yield* refused(checked.left);

  const noteId = yield* ledgerWrite({
    kind: "note",
    toolName: NoteUpdate.name,
    limitMessage: NOTE_LIMIT_MESSAGE,
    failedMessage: NOTE_FAILED_MESSAGE,
    write: applyNoteUpdate({ plan: checked.right, now }),
    targetRef: identity,
  });

  return { updated: true as const, noteId };
});

export const NoteDoneLive = Effect.fn("circleAgent.NoteDoneLive")(function* ({
  noteId,
}: Tool.Parameters<typeof NoteDone>): EffectToolFn<typeof NoteDone> {
  const now = yield* Clock.currentTimeMillis;

  const checked = yield* withSafeToolFailure(checkChangeableNote(noteId));

  if (Either.isLeft(checked)) return yield* refused(checked.left);

  const done = yield* ledgerWrite({
    kind: "note",
    toolName: NoteDone.name,
    limitMessage: NOTE_LIMIT_MESSAGE,
    failedMessage: NOTE_FAILED_MESSAGE,
    write: markNoteDone({ noteId: checked.right.id, now }),
    targetRef: identity,
  });

  return { done: true as const, noteId: done };
});
