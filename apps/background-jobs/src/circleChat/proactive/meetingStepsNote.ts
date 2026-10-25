import type { CallSummaryNextStep } from "@reintersect/calls";
import type { Prisma } from "@reintersect/database";
import type { MeetingStepsStage } from "#jobDefinitions/followUpMeetingSteps";
import { createHash } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_NOTE_ACTIVE_CAP, NOTE_TEXT_MAX_LENGTH } from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { activeNoteWhere } from "#circleAgent/notepad/audience";

const NOTE_ID_LENGTH = 24;

const NOTE_SELECT = {
  id: true,
  status: true,
  text: true,
  authorKind: true,
  createdAt: true,
} satisfies Prisma.CircleAgentNoteSelect;

type MeetingStepsNote = Prisma.CircleAgentNoteGetPayload<{ select: typeof NOTE_SELECT }>;

const NOTE_WORDING: Record<MeetingStepsStage, { readonly lead: string; readonly ask: string }> = {
  reintersect: {
    lead: "people asked Reintersect to take these next steps",
    ask: "Do them here, or offer to.",
  },
  unowned: {
    lead: "nobody took these next steps",
    ask: "Leave any step someone has since taken on, started or done in this conversation. Offer to take on each step still open, or ask who will.",
  },
};

const stepText = ({ text, due }: CallSummaryNextStep) =>
  due === null ? text : `${text} (due ${due})`;

interface NoteTextOptions {
  readonly stage: MeetingStepsStage;
  readonly title: string;
  readonly steps: ReadonlyArray<CallSummaryNextStep>;
}

const noteText = ({ stage, title, steps }: NoteTextOptions) => {
  const { lead, ask } = NOTE_WORDING[stage];
  const opening = `After the meeting "${title}", ${lead}: `;
  const closing = `. ${ask}`;
  const room = NOTE_TEXT_MAX_LENGTH - opening.length - closing.length;
  const listed = Array.join(Array.map(steps, stepText), "; ");
  const fitted = listed.length > room ? `${listed.slice(0, room - 1).trimEnd()}…` : listed;

  return `${opening}${fitted}${closing}`;
};

interface RefreshNoteTextOptions {
  readonly note: MeetingStepsNote;
  readonly text: string;
  readonly nowMs: number;
}

const refreshNoteText = Effect.fn("circleChat.proactive.meetingSteps.refreshNote")(function* ({
  note,
  text,
  nowMs,
}: RefreshNoteTextOptions) {
  const db = yield* PrismaService;

  const stale = note.status === "active" && note.authorKind === "agent" && note.text !== text;

  yield* db.circleAgentNote
    .updateMany({
      where: { id: note.id, status: "active", authorKind: "agent" },
      data: { text, editedAt: new Date(nowMs) },
    })
    .pipe(Effect.when(() => stale));

  return stale ? { ...note, text } : note;
});

const noteId = (callId: string, stage: MeetingStepsStage) =>
  `n${createHash("sha256").update(`meeting-steps:${callId}:${stage}`).digest("hex").slice(0, NOTE_ID_LENGTH)}`;

export interface EnsureMeetingStepsNoteOptions extends NoteTextOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: string;
  readonly postId: string;
  readonly nowMs: number;
}

export const ensureMeetingStepsNote = Effect.fn("circleChat.proactive.meetingSteps.note")(
  function* ({
    callId,
    organizationId,
    teamId,
    postId,
    nowMs,
    ...wording
  }: EnsureMeetingStepsNoteOptions) {
    const db = yield* PrismaService;

    const id = noteId(callId, wording.stage);
    const text = noteText(wording);
    const existing = yield* db.circleAgentNote.findUnique({ where: { id }, select: NOTE_SELECT });
    const refreshed = yield* Effect.transposeMapOption(Option.fromNullable(existing), (note) =>
      refreshNoteText({ note, text, nowMs }),
    );

    if (Option.isSome(refreshed)) return refreshed;

    const active = yield* db.circleAgentNote.count({
      where: { AND: [activeNoteWhere(new Date(nowMs)), { audience: "circle", teamId }] },
    });

    if (active >= CIRCLE_NOTE_ACTIVE_CAP) return Option.none();

    yield* db.circleAgentNote.createMany({
      data: [
        {
          id,
          organizationId,
          audience: "circle",
          teamId,
          kind: "followUp",
          text,
          anchorPostId: postId,
          sourcePostId: postId,
          authorKind: "agent",
          createdAt: new Date(nowMs),
        },
      ],
      skipDuplicates: true,
    });

    return Option.fromNullable(
      yield* db.circleAgentNote.findUnique({ where: { id }, select: NOTE_SELECT }),
    );
  },
);
