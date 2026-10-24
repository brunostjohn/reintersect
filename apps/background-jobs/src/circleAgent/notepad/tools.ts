import type { ToolSet } from "ai";
import type { MakeNotepadToolsOptions, NotepadTurn } from "./types";
import { type Tool, Toolkit } from "@effect/ai";
import { effectToolkitToAiSdkToolset } from "@reintersect/effect/ai";
import { Array, Effect, Record } from "effect";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { CancelRoutine, CancelRoutineLive, CancelWatch, CancelWatchLive } from "./cancelSchedules";
import { CreateRoutine, CreateRoutineLive } from "./createRoutine";
import { CreateWatch, CreateWatchLive } from "./createWatch";
import { NoteDone, NoteDoneLive, NoteUpdate, NoteUpdateLive } from "./noteChange";
import { NoteWrite, NoteWriteLive } from "./noteWrite";
import { notepadToolOffers } from "./policy";
import { CircleAgentNotepadTurn } from "./types";

export const NOTE_TOOL_NAMES: ReadonlyArray<string> = [
  NoteWrite.name,
  NoteUpdate.name,
  NoteDone.name,
];

export const ROUTINE_TOOL_NAMES: ReadonlyArray<string> = [CreateRoutine.name, CancelRoutine.name];

export const WATCH_TOOL_NAMES: ReadonlyArray<string> = [CreateWatch.name, CancelWatch.name];

export const NOTEPAD_TOOL_NAMES = Array.flatten([
  NOTE_TOOL_NAMES,
  ROUTINE_TOOL_NAMES,
  WATCH_TOOL_NAMES,
]);

export const NotepadToolkit = Toolkit.make(
  NoteWrite,
  NoteUpdate,
  NoteDone,
  CreateRoutine,
  CancelRoutine,
  CreateWatch,
  CancelWatch,
);

type NotepadToolkitTools = (typeof NotepadToolkit)["tools"];

export type NotepadToolServices = Exclude<
  Tool.Requirements<NotepadToolkitTools[keyof NotepadToolkitTools]>,
  CircleAgentNotepadTurn | CircleAgentWriteLedger
>;

export const NotepadToolkitLive = NotepadToolkit.toLayer(
  Effect.succeed({
    NoteWrite: NoteWriteLive,
    NoteUpdate: NoteUpdateLive,
    NoteDone: NoteDoneLive,
    CreateRoutine: CreateRoutineLive,
    CancelRoutine: CancelRoutineLive,
    CreateWatch: CreateWatchLive,
    CancelWatch: CancelWatchLive,
  } satisfies Toolkit.HandlersFrom<NotepadToolkitTools>),
);

export const offeredNotepadToolNames = (
  turn: Pick<NotepadTurn, "trigger" | "external" | "connected">,
) => {
  const offers = notepadToolOffers(turn);

  return Array.flatten([
    offers.notes ? NOTE_TOOL_NAMES : [],
    offers.routines ? ROUTINE_TOOL_NAMES : [],
    offers.watches ? WATCH_TOOL_NAMES : [],
  ]);
};

export const makeNotepadTools = Effect.fn("circleAgent.notepad.makeTools")(function* ({
  turn,
  ledger,
}: MakeNotepadToolsOptions) {
  const runtime = yield* Effect.runtime<NotepadToolServices>();

  const names = offeredNotepadToolNames(turn);
  const tools: ToolSet = yield* effectToolkitToAiSdkToolset({
    toolkit: NotepadToolkit,
    runtime,
    transformToolEffect: (effect) =>
      effect.pipe(
        Effect.provideService(CircleAgentNotepadTurn, turn),
        Effect.provideService(CircleAgentWriteLedger, ledger),
      ),
  }).pipe(Effect.provide(NotepadToolkitLive));

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turn.turnId,
    "circle_agent.notepad_tool_count": Array.length(names),
  });

  return { tools: Record.filter(tools, (_, name) => Array.contains(names, name)), names };
});
