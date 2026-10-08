import { isActiveDecisionRunStatus } from "@reintersect/decisions/utils";
import { Duration } from "effect";

export const STALE_DECISION_RUN_MS = Duration.toMillis(Duration.minutes(15));

export type DecisionSheetMode = "resolve" | "update" | "retry";

interface DecisionRunSnapshot {
  status: string;
  updatedAt: number;
}

export interface DecisionStateInput {
  decided: boolean;
  run: DecisionRunSnapshot | null | undefined;
  now: number;
}

interface PhaseFlags {
  decided: boolean;
  running: boolean;
  failed: boolean;
}

export type DecisionPhase = "decided" | "running" | "failed" | "hidden";

const phaseOf = ({ decided, running, failed }: PhaseFlags): DecisionPhase => {
  if (decided) return "decided";
  if (running) return "running";
  if (failed) return "failed";
  return "hidden";
};

export const deriveDecisionState = ({ decided, run, now }: DecisionStateInput) => {
  const active = run ? isActiveDecisionRunStatus(run.status) : false;
  const running = active && now - (run?.updatedAt ?? 0) < STALE_DECISION_RUN_MS;
  const insufficient = run?.status === "insufficient";
  const failed = run?.status === "failed" || insufficient || (active && !running);

  return {
    active,
    running,
    failed,
    insufficient,
    updating: decided && running && run?.status !== "publishing",
    updateFailed: decided && failed,
    phase: phaseOf({ decided, running, failed }),
  };
};

export const staleDelayFor = ({ run, now }: Omit<DecisionStateInput, "decided">) => {
  if (!(run && isActiveDecisionRunStatus(run.status))) return null;
  const remaining = STALE_DECISION_RUN_MS - (now - run.updatedAt);
  return remaining > 0 ? remaining : null;
};
