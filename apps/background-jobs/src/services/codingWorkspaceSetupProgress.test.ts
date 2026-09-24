import type { WorkspaceSetupStep } from "./codingWorkspaceSetupTypes";
import { describe, expect, it } from "@effect/vitest";
import { decodeRepositorySetupProgress } from "@reintersect/effect/schema";
import { Option } from "effect";
import {
  advanceSetupStepTimings,
  emptySetupStepTimings,
  setupProgressSummary,
  setupStepSignature,
} from "./codingWorkspaceSetupProgress";

const step = (
  command: string,
  state: WorkspaceSetupStep["state"],
  output = "",
): WorkspaceSetupStep => ({ command, output, state });

const decoded = (summary: string) =>
  Option.getOrThrowWith(decodeRepositorySetupProgress(summary), () => new Error("undecodable"));

describe("setupStepSignature", () => {
  it("changes when a step transitions and not when its output grows", () => {
    const running = [step("pnpm install", "running")];

    expect(setupStepSignature(running)).toBe(
      setupStepSignature([step("pnpm install", "running", "resolving…")]),
    );
    expect(setupStepSignature(running)).not.toBe(
      setupStepSignature([step("pnpm install", "completed")]),
    );
  });
});

describe("setupProgressSummary", () => {
  it("records a settled step's duration and leaves the running one open", () => {
    const first = advanceSetupStepTimings({
      now: 1000,
      steps: [step("corepack enable", "running")],
      timings: emptySetupStepTimings,
    });
    const second = advanceSetupStepTimings({
      now: 3400,
      steps: [step("corepack enable", "completed"), step("pnpm install", "running")],
      timings: first,
    });

    const progress = decoded(
      setupProgressSummary({
        durationMilliseconds: 3400,
        steps: [step("corepack enable", "completed"), step("pnpm install", "running")],
        timings: second,
      }),
    );

    expect(progress.durationMilliseconds).toBe(3400);
    expect(progress.steps).toStrictEqual([
      { command: "corepack enable", state: "completed", durationMilliseconds: 2400 },
      { command: "pnpm install", state: "running" },
    ]);
  });

  it("keeps a settled step's duration frozen across later publishes", () => {
    const steps = [step("pnpm install", "completed")];
    const settled = advanceSetupStepTimings({
      now: 60_000,
      steps: [step("pnpm install", "running")],
      timings: emptySetupStepTimings,
    });
    const transitioned = advanceSetupStepTimings({ now: 80_000, steps, timings: settled });
    const later = advanceSetupStepTimings({ now: 200_000, steps, timings: transitioned });

    expect(
      decoded(setupProgressSummary({ durationMilliseconds: 200_000, steps, timings: later }))
        .steps[0]?.durationMilliseconds,
    ).toBe(20_000);
  });

  it("omits a duration for a step that was never observed running", () => {
    const steps = [step("pnpm build", "failed")];
    const timings = advanceSetupStepTimings({ now: 500, steps, timings: emptySetupStepTimings });

    expect(
      decoded(setupProgressSummary({ durationMilliseconds: 500, steps, timings })).steps[0],
    ).toStrictEqual({ command: "pnpm build", state: "failed" });
  });

  it("drops the oldest steps so the summary fits the stored limit", () => {
    const steps = globalThis.Array.from({ length: 200 }, (_, index) =>
      step(`pnpm --filter package-${index} run a-fairly-long-command-name`, "completed"),
    );

    const summary = setupProgressSummary({
      durationMilliseconds: 10_000,
      steps,
      timings: emptySetupStepTimings,
    });
    const progress = decoded(summary);

    expect(summary.length).toBeLessThanOrEqual(4096);
    expect(progress.steps.length).toBeLessThan(steps.length);
    expect(progress.steps.at(-1)?.command).toBe(steps.at(-1)?.command);
  });
});
