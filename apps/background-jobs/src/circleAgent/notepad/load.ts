import type { LoadCircleAgentNotepadOptions, NotepadAnchors, NotepadNote } from "./types";
import { type Prisma, PrismaService } from "@reintersect/database";
import {
  CIRCLE_NOTE_ACTIVE_CAP,
  CIRCLE_ROUTINE_CAP,
  CIRCLE_WATCH_CAP,
  NOTE_DONE_RETENTION,
  WORKSPACE_NOTE_ACTIVE_CAP,
} from "@reintersect/effect/schema";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Order, pipe } from "effect";
import { activeNoteWhere, noteAudienceWhere, unexpiredNoteWhere } from "./audience";

export const NOTEPAD_NOTE_BUDGET = 30;

export const NOTEPAD_CHAR_BUDGET = 4000;

export const NOTEPAD_DONE_LIMIT = 5;

const DONE_WINDOW_ROWS = 50;

const NOTE_LOAD_LIMIT = CIRCLE_NOTE_ACTIVE_CAP + WORKSPACE_NOTE_ACTIVE_CAP + DONE_WINDOW_ROWS;

const NOTE_SELECT = {
  id: true,
  kind: true,
  audience: true,
  status: true,
  text: true,
  createdAt: true,
  expiresAt: true,
  doneAt: true,
  anchorPostId: true,
  anchorTeam: { select: { id: true, name: true } },
  anchorMember: {
    select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
  },
} satisfies Prisma.CircleAgentNoteSelect;

const ROUTINE_SELECT = {
  id: true,
  title: true,
  instruction: true,
  weekdays: true,
  monthDay: true,
  minuteOfDay: true,
  timeZone: true,
  nextRunAt: true,
} satisfies Prisma.CircleAgentRoutineSelect;

type NoteRow = Prisma.CircleAgentNoteGetPayload<{ select: typeof NOTE_SELECT }>;

type RoutineRow = Prisma.CircleAgentRoutineGetPayload<{ select: typeof ROUTINE_SELECT }>;

const toNote = (row: NoteRow) => ({
  id: row.id,
  kind: row.kind,
  audience: row.audience,
  text: row.text,
  createdAt: row.createdAt,
  expiresAt: Option.fromNullable(row.expiresAt),
  doneAt: Option.fromNullable(row.doneAt),
  anchorPostId: Option.fromNullable(row.anchorPostId),
  anchorTeam: Option.fromNullable(row.anchorTeam),
  anchorMember: Option.map(Option.fromNullable(row.anchorMember), ({ id, user }) => ({
    id,
    name: userDisplayName(user),
  })),
});

interface RankNotesOptions {
  readonly anchors: NotepadAnchors;
  readonly circleId: string;
}

const anchorTier = ({ anchors, circleId }: RankNotesOptions) => {
  const tiers: ReadonlyArray<(note: NotepadNote) => boolean> = [
    (note) => Option.exists(note.anchorPostId, (id) => Option.contains(anchors.postId, id)),
    (note) => Option.exists(note.anchorMember, ({ id }) => Array.contains(anchors.memberIds, id)),
    (note) => Option.exists(note.anchorTeam, ({ id }) => id === circleId),
  ];

  return (note: NotepadNote) =>
    Option.getOrElse(
      Array.findFirstIndex(tiers, (matches) => matches(note)),
      () => Array.length(tiers),
    );
};

const rankNotes = (notes: ReadonlyArray<NotepadNote>, options: RankNotesOptions) =>
  Array.sort(
    notes,
    Order.combineAll([
      Order.mapInput(Order.number, anchorTier(options)),
      Order.mapInput(Order.reverse(Order.Date), (note: NotepadNote) => note.createdAt),
      Order.mapInput(Order.reverse(Order.string), (note: NotepadNote) => note.id),
    ]),
  );

const withinNoteBudget = (ranked: ReadonlyArray<NotepadNote>) => {
  const totals = Array.drop(
    Array.scan(ranked, 0, (total, note) => total + note.text.length),
    1,
  );

  return pipe(
    Array.zip(ranked, totals),
    Array.takeWhile(
      ([, total], index) => index < NOTEPAD_NOTE_BUDGET && total <= NOTEPAD_CHAR_BUDGET,
    ),
    Array.map(([note]) => note),
  );
};

const toRoutine = ({ nextRunAt, ...routine }: RoutineRow) => ({
  ...routine,
  nextRunAt: Option.fromNullable(nextRunAt),
});

export const loadCircleAgentNotepad = Effect.fn("circleAgent.notepad.load")(function* ({
  organizationId,
  circleId,
  connected,
  asOf,
  anchors,
}: LoadCircleAgentNotepadOptions) {
  const db = yield* PrismaService;

  const doneSince = new Date(asOf.getTime() - Duration.toMillis(NOTE_DONE_RETENTION));
  const [noteRows, routineRows, watchRows] = yield* Effect.all(
    [
      db.circleAgentNote.findMany({
        where: {
          AND: [
            noteAudienceWhere({ organizationId, circleId, connected }),
            unexpiredNoteWhere(asOf),
            {
              OR: [{ status: "active" }, { status: "done", doneAt: { gte: doneSince } }],
            },
          ],
        },
        orderBy: [
          { status: "asc" },
          { doneAt: { sort: "desc", nulls: "last" } },
          { createdAt: "desc" },
          { id: "desc" },
        ],
        take: NOTE_LOAD_LIMIT,
        select: NOTE_SELECT,
      }),
      db.circleAgentRoutine.findMany({
        where: { teamId: circleId, status: "active" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: CIRCLE_ROUTINE_CAP,
        select: ROUTINE_SELECT,
      }),
      db.circleAgentWatch.findMany({
        where: { teamId: circleId, status: "active" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: CIRCLE_WATCH_CAP,
        select: { id: true, topic: true, description: true, terms: true },
      }),
    ],
    { concurrency: 3 },
  );
  const [doneRows, activeRows] = Array.partition(noteRows, (row) => row.status === "active");
  const ranked = rankNotes(Array.map(activeRows, toNote), { anchors, circleId });
  const notes = withinNoteBudget(ranked);

  yield* Effect.annotateCurrentSpan({
    "circle_agent.notepad_notes": Array.length(notes),
    "circle_agent.notepad_omitted": Array.length(ranked) - Array.length(notes),
  });

  return {
    notes,
    omittedNotes: Array.length(ranked) - Array.length(notes),
    recentlyDone: Array.map(Array.take(doneRows, NOTEPAD_DONE_LIMIT), toNote),
    routines: Array.map(routineRows, toRoutine),
    watches: watchRows,
  };
});

export const instructionNotesFor = Effect.fn("circleAgent.notepad.instructionNotesFor")(function* (
  circleId: string,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const rows = yield* db.circleAgentNote.findMany({
    where: {
      AND: [
        { teamId: circleId, audience: "circle", kind: "instruction" },
        activeNoteWhere(new Date(now)),
      ],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: CIRCLE_NOTE_ACTIVE_CAP,
    select: { id: true, text: true, createdAt: true, requestedByMemberId: true },
  });

  return Array.map(rows, ({ id, text, createdAt, requestedByMemberId }) => ({
    id,
    text,
    createdAt,
    requestedByMemberId: Option.fromNullable(requestedByMemberId),
  }));
});
