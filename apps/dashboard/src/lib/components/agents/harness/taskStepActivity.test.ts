import type { TaskPhase } from "$lib/components/agents/activity/types";
import type { HarnessBackgroundCommandStep, HarnessSubagentStep } from "./types";
import { describe, expect, it } from "vitest";
import {
  getBackgroundCommandTaskActivity,
  getSubagentTaskActivity,
  subagentDescription,
} from "./taskStepActivity";

const SUBAGENT: HarnessSubagentStep = {
  kind: "subagent",
  description: "Map the command rows",
  background: false,
};

const UNDESCRIBED: HarnessSubagentStep = { kind: "subagent", background: true };

const COMMAND: HarnessBackgroundCommandStep = {
  kind: "backgroundCommand",
  command: "pnpm dev --port 5173",
};

const subagentLabel = (phase: TaskPhase, step = SUBAGENT, description = "") =>
  getSubagentTaskActivity({ step, task: { description }, phase });

describe("subagent step wording from its task row", () => {
  it.each([
    ["running", "Running a subagent to map the command rows…", "bot"],
    ["stillRunning", "Still running a subagent to map the command rows.", "bot"],
    ["completed", "Ran a subagent to map the command rows.", "bot"],
    ["failed", "Subagent failed to map the command rows.", "alert"],
    ["cancelled", "Stopped a subagent to map the command rows.", "ban"],
    ["lost", "The subagent to map the command rows stopped with the sandbox.", "alert"],
  ] as const)("reads a %s row as %s", (phase, label, icon) => {
    const activity = subagentLabel(phase);

    expect(activity.label).toBe(label);
    expect(activity.icon.type).toBe(icon);
  });

  it.each([
    ["running", "Running a subagent…"],
    ["stillRunning", "Still running a subagent."],
    ["completed", "Ran a subagent."],
    ["failed", "Subagent failed."],
    ["cancelled", "Stopped a subagent."],
    ["lost", "A subagent stopped with the sandbox."],
  ] as const)("reads a %s row with no description as %s", (phase, label) => {
    expect(subagentLabel(phase, UNDESCRIBED).label).toBe(label);
  });

  it("falls back to the row's description when the call carried none", () => {
    expect(subagentLabel("running", UNDESCRIBED, "Audit the queue rows").label).toBe(
      "Running a subagent to audit the queue rows…",
    );
    expect(subagentDescription({ step: SUBAGENT, task: { description: "Other" } })).toBe(
      "Map the command rows",
    );
    expect(subagentDescription({ step: UNDESCRIBED, task: { description: "  " } })).toBe("");
  });
});

describe("background command wording from its task row", () => {
  it.each([
    ["running", "Running pnpm dev --port 5173 in the background…", "terminal"],
    ["stillRunning", "Still running pnpm dev --port 5173 in the background.", "terminal"],
    ["completed", "Ran pnpm dev --port 5173 in the background.", "terminal"],
    ["failed", "Failed to run pnpm dev --port 5173 in the background.", "alert"],
    ["cancelled", "Stopped pnpm dev --port 5173.", "ban"],
    ["lost", "pnpm dev --port 5173 stopped with the sandbox.", "alert"],
  ] as const)("reads a %s row as %s", (phase, label, icon) => {
    const activity = getBackgroundCommandTaskActivity({ step: COMMAND, phase });

    expect(activity.label).toBe(label);
    expect(activity.icon.type).toBe(icon);
    expect(activity.labelParts?.find(({ kind }) => kind === "subject")?.text).toBe(
      "pnpm dev --port 5173",
    );
  });
});
