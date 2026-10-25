import type { JSONContent } from "@tiptap/core";
import type { CallDoIt, DoItStart } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Duration, Effect, Match, Schedule } from "effect";
import { doItFor } from "$lib/components/calls/room/liveDoIts";

export const DO_IT_LEAD_MS = 10_000;

export const DO_IT_WINDOW_MS = 120_000;

export const RECAP_DO_IT_REACH_MS = 60_000;

export const DO_IT_RELAY_WAIT = Duration.seconds(3);

const DO_IT_RELAY_POLL = Duration.millis(100);

export type DoItAttempt = DoItStart | "pending" | null;

export type DoItPhase =
  | "idle"
  | "pending"
  | "taken"
  | "noModel"
  | "startFailed"
  | "running"
  | "done"
  | "failed";

export interface DoItPhaseOptions {
  readonly doIt: CallDoIt | null;
  readonly attempt: DoItAttempt;
  readonly blocked: boolean;
}

export interface DoItLabelOptions {
  readonly name: string | null;
  readonly noun: string;
}

export const doItPhase = ({ doIt, attempt, blocked }: DoItPhaseOptions): DoItPhase => {
  if (doIt !== null) return doIt.state;
  if (attempt === "started") return "pending";
  if (attempt === "failed") return "startFailed";
  if (attempt !== null) return attempt;

  return blocked ? "noModel" : "idle";
};

export const canDoIt = (phase: DoItPhase) => phase === "idle" || phase === "startFailed";

export const isDoItButton = (phase: DoItPhase) =>
  phase === "idle" || phase === "pending" || phase === "startFailed" || phase === "noModel";

export const doItLabel = (phase: DoItPhase, { name, noun }: DoItLabelOptions) =>
  Match.value(phase).pipe(
    Match.whenOr("idle", "pending", "noModel", () => m.calls_panel_do_it()),
    Match.when("startFailed", () => m.calls_panel_do_it_start_failed()),
    Match.when("taken", () => m.calls_panel_do_it_taken({ noun })),
    Match.when("running", () => m.calls_panel_do_it_on_it({ name: name ?? "", noun })),
    Match.when("done", () => m.calls_panel_do_it_done({ name: name ?? "", noun })),
    Match.when("failed", () => m.calls_panel_do_it_failed({ name: name ?? "", noun })),
    Match.exhaustive,
  );

export const doItWindow = (atMs: number) => {
  const toMs = Math.round(atMs) + DO_IT_LEAD_MS;

  return { fromMs: Math.max(0, toMs - DO_IT_WINDOW_MS), toMs };
};

export const recapDoItWindow = (atMs: number) => ({
  fromMs: Math.max(0, Math.round(atMs) - RECAP_DO_IT_REACH_MS),
  toMs: Math.round(atMs) + RECAP_DO_IT_REACH_MS,
});

export const doItNote = (task: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: task }] }],
});

export const refusedDoItStart = (doIts: () => readonly CallDoIt[], echoId: string) =>
  Effect.runPromise(
    Effect.sync(() => doItFor(doIts(), echoId)).pipe(
      Effect.flatMap(Effect.fromNullable),
      Effect.retry(Schedule.spaced(DO_IT_RELAY_POLL)),
      Effect.timeout(DO_IT_RELAY_WAIT),
      Effect.match({ onFailure: (): DoItStart => "failed", onSuccess: (): DoItStart => "taken" }),
    ),
  );
