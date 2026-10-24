import type { CircleAgentTrigger, TeamVisibility } from "@reintersect/database/generatedClient";
import type { CircleAgentNoteAudience, CircleAgentNoteKind } from "@reintersect/effect/schema";
import type { Option } from "effect";
import type { CircleAgentWriteLedgerService } from "#circleAgent/ledgerTypes";
import { Context } from "effect";

export const NOTEPAD_MATERIAL_TAGS = {
  notes: "notes",
  instructions: "instructions",
} as const;

export interface NotepadAsker {
  readonly memberId: string;
  readonly userId: string;
}

export interface NotepadTurn {
  readonly turnId: string;
  readonly organizationId: string;
  readonly circleId: string;
  readonly visibility: TeamVisibility;
  readonly external: boolean;
  readonly connected: boolean;
  readonly audienceAllPublic: boolean;
  readonly trigger: CircleAgentTrigger;
  readonly asker: Option.Option<NotepadAsker>;
  readonly timeZone: string | null;
  readonly postId: Option.Option<string>;
}

export class CircleAgentNotepadTurn extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentNotepadTurn",
)<CircleAgentNotepadTurn, NotepadTurn>() {}

export interface MakeNotepadToolsOptions {
  readonly turn: NotepadTurn;
  readonly ledger: CircleAgentWriteLedgerService;
}

export interface NotepadAnchors {
  readonly postId: Option.Option<string>;
  readonly memberIds: ReadonlyArray<string>;
}

export interface LoadCircleAgentNotepadOptions {
  readonly organizationId: string;
  readonly circleId: string;
  readonly connected: boolean;
  readonly asOf: Date;
  readonly anchors: NotepadAnchors;
}

export interface NotepadNamedRef {
  readonly id: string;
  readonly name: string;
}

export interface NotepadNote {
  readonly id: string;
  readonly kind: CircleAgentNoteKind;
  readonly audience: CircleAgentNoteAudience;
  readonly text: string;
  readonly createdAt: Date;
  readonly expiresAt: Option.Option<Date>;
  readonly doneAt: Option.Option<Date>;
  readonly anchorPostId: Option.Option<string>;
  readonly anchorTeam: Option.Option<NotepadNamedRef>;
  readonly anchorMember: Option.Option<NotepadNamedRef>;
}

export interface RoutineDays {
  readonly weekdays: ReadonlyArray<number>;
  readonly monthDay: number | null;
}

export interface RoutineSlot extends RoutineDays {
  readonly minuteOfDay: number;
}

export interface RoutineCadence extends RoutineSlot {
  readonly timeZone: string;
}

export interface NotepadRoutine extends RoutineCadence {
  readonly id: string;
  readonly title: string;
  readonly instruction: string;
  readonly nextRunAt: Option.Option<Date>;
}

export interface NotepadWatch {
  readonly id: string;
  readonly topic: string;
  readonly description: string;
  readonly terms: ReadonlyArray<string>;
}

export interface CircleAgentNotepad {
  readonly notes: ReadonlyArray<NotepadNote>;
  readonly omittedNotes: number;
  readonly recentlyDone: ReadonlyArray<NotepadNote>;
  readonly routines: ReadonlyArray<NotepadRoutine>;
  readonly watches: ReadonlyArray<NotepadWatch>;
}
