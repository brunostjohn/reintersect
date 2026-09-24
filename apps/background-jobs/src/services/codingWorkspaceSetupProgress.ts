import type { WorkspaceSetupStep } from "./codingWorkspaceSetupTypes";
import { encodeRepositorySetupProgress } from "@reintersect/effect/schema";
import { Array, HashMap, Option } from "effect";

export type SetupStepTiming =
  | { readonly _tag: "running"; readonly startedAt: number }
  | { readonly _tag: "settled"; readonly durationMilliseconds: number | undefined };

export type SetupStepTimings = HashMap.HashMap<string, SetupStepTiming>;

export const emptySetupStepTimings: SetupStepTimings = HashMap.empty();

export const setupStepSignature = (steps: ReadonlyArray<WorkspaceSetupStep>) =>
  steps.map(({ state, command }) => `${state}:${command}`).join("\n");

interface AdvanceSetupStepTimingsOptions {
  readonly now: number;
  readonly steps: ReadonlyArray<WorkspaceSetupStep>;
  readonly timings: SetupStepTimings;
}

const advanced = (
  timing: Option.Option<SetupStepTiming>,
  step: WorkspaceSetupStep,
  now: number,
): SetupStepTiming =>
  Option.match(timing, {
    onNone: () =>
      step.state === "running"
        ? { _tag: "running", startedAt: now }
        : { _tag: "settled", durationMilliseconds: undefined },
    onSome: (current) =>
      current._tag === "running" && step.state !== "running"
        ? { _tag: "settled", durationMilliseconds: now - current.startedAt }
        : current,
  });

export const advanceSetupStepTimings = ({ now, steps, timings }: AdvanceSetupStepTimingsOptions) =>
  Array.reduce(steps, timings, (current, step) =>
    HashMap.modifyAt(current, step.command, (timing) => Option.some(advanced(timing, step, now))),
  );

interface SetupProgressSummaryOptions {
  readonly durationMilliseconds: number;
  readonly steps: ReadonlyArray<WorkspaceSetupStep>;
  readonly timings: SetupStepTimings;
}

const stepDuration = (timings: SetupStepTimings, command: string) =>
  HashMap.get(timings, command).pipe(
    Option.map((timing) => (timing._tag === "settled" ? timing.durationMilliseconds : undefined)),
    Option.getOrUndefined,
  );

export const setupProgressSummary = ({
  durationMilliseconds,
  steps,
  timings,
}: SetupProgressSummaryOptions) =>
  encodeRepositorySetupProgress({
    durationMilliseconds,
    steps: Array.map(steps, ({ command, state }) => ({
      command,
      state,
      durationMilliseconds: stepDuration(timings, command),
    })),
  });
