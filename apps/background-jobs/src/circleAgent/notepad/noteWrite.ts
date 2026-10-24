import type { EffectToolFn } from "@reintersect/effect/ai";
import type { CircleAgentNoteAudience, CircleAgentNoteKind } from "@reintersect/effect/schema";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  CircleAgentNoteAudienceSchema,
  CircleAgentNoteKindSchema,
  NoteTextSchema,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Clock, Effect, Either, identity, Option, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import { resolveNoteAnchors } from "./noteAnchors";
import {
  NOTE_FAILED_MESSAGE,
  NOTE_LIMIT_MESSAGE,
  NOTE_TEXT_DESCRIPTION,
  noteCapRefusal,
  optionalNoteExpiry,
  UNTIL_DESCRIPTION,
} from "./noteRules";
import { noteWriteRefusal } from "./policy";
import { ledgerWrite, notepadSession, refused } from "./toolFlow";
import { CircleAgentNotepadTurn, NOTEPAD_MATERIAL_TAGS } from "./types";

export const NoteWrite = Tool.make("NoteWrite", {
  description: `Keep a note in your notepad so you remember something after this conversation ends. Write one for what's worth carrying forward: who's working on what, open threads you're watching, hunches you want to check later, standing instructions people give you, and preferences people state. Write an instruction or a preference only when a person states it. People can see, edit and delete every note. A workspace note is read in every public circle, so never put secrets, credentials or anything from a private circle in one. Your notes are in <${NOTEPAD_MATERIAL_TAGS.notes}> and <${NOTEPAD_MATERIAL_TAGS.instructions}>; change one of those with NoteUpdate or NoteDone instead of writing a duplicate. In a circle connected to another workspace you can only keep instructions. You can change your notepad up to ${MAX_CIRCLE_WRITES.note} times per turn.`,
  parameters: {
    kind: Schema.propertySignature(CircleAgentNoteKindSchema).annotations({
      description:
        "What the note is: watching (an open thread you're keeping an eye on), hunch (something you suspect and want to check), followUp (something to come back to), fact (something true about the work or the people), instruction (a standing request from a person about how you work in this circle) or preference (how a person likes things done).",
    }),
    text: Schema.propertySignature(NoteTextSchema).annotations({
      description: NOTE_TEXT_DESCRIPTION,
    }),
    audience: Schema.optional(CircleAgentNoteAudienceSchema).annotations({
      description:
        "Who can see the note: circle (the default, only this circle) or workspace (everyone in the workspace, only from a public circle). Instructions are always circle notes.",
    }),
    about: Schema.optional(
      Schema.Struct({
        conversation: Schema.optional(Schema.String).annotations({
          description:
            "this for the conversation you're answering in, or the id of another conversation the note is about.",
        }),
        memberId: Schema.optional(Schema.String).annotations({
          description:
            'The id of the person the note is about, from a person Mention (<Mention type="person" id="…">).',
        }),
        circleId: Schema.optional(Schema.String).annotations({
          description: "The id of the circle the note is about.",
        }),
      }),
    ).annotations({
      description:
        "What the note is about, so it comes up first when that conversation, person or circle does. Leave it out for a general note.",
    }),
    until: Schema.optional(Schema.String).annotations({ description: UNTIL_DESCRIPTION }),
  },
  success: Schema.Struct({
    written: Schema.Literal(true).annotations({ description: "The note is in your notepad." }),
    noteId: Schema.String.annotations({ description: "The new note's id." }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [PrismaService, AnalyticsService, CircleAgentNotepadTurn, CircleAgentWriteLedger],
})
  .annotate(Tool.Title, "Write a note")
  .annotate(InvocationStatus, { invoking: "Writing a note", invoked: "Wrote a note" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

type NoteWriteParams = Tool.Parameters<typeof NoteWrite>;

interface NotePlan {
  readonly kind: CircleAgentNoteKind;
  readonly text: string;
  readonly audience: CircleAgentNoteAudience;
  readonly anchorPostId: string | null;
  readonly anchorTeamId: string | null;
  readonly anchorMemberId: string | null;
  readonly expiresAt: Option.Option<Date>;
}

interface CheckNoteWriteOptions {
  readonly params: NoteWriteParams;
  readonly now: number;
}

const checkNoteWrite = Effect.fn("circleAgent.notepad.checkNoteWrite")(function* ({
  params,
  now,
}: CheckNoteWriteOptions) {
  const turn = yield* CircleAgentNotepadTurn;

  const audience = params.audience ?? "circle";
  const policy = noteWriteRefusal({ kind: params.kind, audience, turn });

  if (Option.isSome(policy)) return Either.left(policy.value);

  const expiry = optionalNoteExpiry({ until: params.until, timeZone: turn.timeZone, now });

  if (Either.isLeft(expiry)) return Either.left(expiry.left);

  const anchors = yield* resolveNoteAnchors(params.about ?? {});

  if (Either.isLeft(anchors)) return Either.left(anchors.left);

  const cap = yield* noteCapRefusal({ audience, now });

  if (Option.isSome(cap)) return Either.left(cap.value);

  return Either.right<NotePlan>({
    kind: params.kind,
    text: params.text,
    audience,
    ...anchors.right,
    expiresAt: expiry.right,
  });
});

interface WriteNoteOptions {
  readonly plan: NotePlan;
  readonly now: number;
}

const writeNote = Effect.fn("circleAgent.notepad.writeNote")(function* ({
  plan,
  now,
}: WriteNoteOptions) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;
  const analytics = yield* AnalyticsService;

  const note = yield* db.circleAgentNote.create({
    data: {
      organizationId: turn.organizationId,
      audience: plan.audience,
      teamId: plan.audience === "circle" ? turn.circleId : null,
      kind: plan.kind,
      text: plan.text,
      anchorPostId: plan.anchorPostId,
      anchorTeamId: plan.anchorTeamId,
      anchorMemberId: plan.anchorMemberId,
      expiresAt: Option.getOrNull(plan.expiresAt),
      sourceTurnId: turn.turnId,
      sourcePostId: Option.getOrNull(turn.postId),
      requestedByMemberId: Option.getOrNull(Option.map(turn.asker, ({ memberId }) => memberId)),
      authorKind: "agent",
      createdAt: new Date(now),
    },
    select: { id: true },
  });

  yield* notepadSession(analytics, turn).capture("circle_agent_note_written", {
    kind: plan.kind,
    audience: plan.audience,
    anchored:
      plan.anchorPostId !== null || plan.anchorTeamId !== null || plan.anchorMemberId !== null,
    expires: Option.isSome(plan.expiresAt),
    trigger: turn.trigger,
    $insert_id: `circle-agent-note-written-${note.id}`,
  });

  return note.id;
});

export const NoteWriteLive = Effect.fn("circleAgent.NoteWriteLive")(function* (
  params: NoteWriteParams,
): EffectToolFn<typeof NoteWrite> {
  const now = yield* Clock.currentTimeMillis;

  const checked = yield* withSafeToolFailure(checkNoteWrite({ params, now }));

  if (Either.isLeft(checked)) return yield* refused(checked.left);

  const noteId = yield* ledgerWrite({
    kind: "note",
    toolName: NoteWrite.name,
    limitMessage: NOTE_LIMIT_MESSAGE,
    failedMessage: NOTE_FAILED_MESSAGE,
    write: writeNote({ plan: checked.right, now }),
    targetRef: identity,
  });

  return { written: true as const, noteId };
});
