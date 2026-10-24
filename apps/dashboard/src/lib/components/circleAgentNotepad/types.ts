import type { QueryResultType } from "@reintersect/database/zero";
import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { queries } from "@reintersect/zero";

export type NotepadNote = QueryResultType<typeof queries.circleAgentNotepad.circleNotes>[number];

export type NotepadRoutine = QueryResultType<
  typeof queries.circleAgentNotepad.circleRoutines
>[number];

export type NotepadWatch = QueryResultType<typeof queries.circleAgentNotepad.circleWatches>[number];

export type NotepadSchedule =
  | { readonly kind: "routine"; readonly row: NotepadRoutine }
  | { readonly kind: "watch"; readonly row: NotepadWatch };

export type NotepadPlace = "circle" | "workspace";

export interface NotepadStartRow {
  readonly id: string;
  readonly createdAt: number;
}

export interface CircleAgentLevelInput {
  readonly stored: CircleAgentLevel | null;
  readonly visibility: "public" | "private";
  readonly external: boolean;
  readonly connected: boolean;
}

export interface NotepadQueryState {
  readonly stale: boolean;
  readonly complete: boolean;
  readonly error: unknown;
  readonly incompleteWithData: boolean;
}

export interface NoteRowActions {
  readonly onStartEdit: () => void;
  readonly onCancelEdit: () => void;
  readonly onSave: (text: string) => void;
  readonly onDelete: () => void;
}
