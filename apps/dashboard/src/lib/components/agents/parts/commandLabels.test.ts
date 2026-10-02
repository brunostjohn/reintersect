import type { CommandOutput } from "./codingActivity";
import { describe, expect, it } from "vitest";
import { commandElapsedMs, commandLabelParts, streamedCommandStatus } from "./commandLabels";

const STARTED_AT = "2026-09-30T12:00:00.000Z";

const EPOCH = new Date(0).toISOString();

const output = (fields: Partial<CommandOutput> = {}): CommandOutput => ({
  commandId: "command-1",
  command: "pnpm test",
  status: "completed",
  startedAt: STARTED_AT,
  finishedAt: "2026-09-30T12:00:12.000Z",
  ...fields,
});

const labelOf = (fields: Partial<CommandOutput>, elapsed: string | undefined) =>
  commandLabelParts({ output: output(fields), elapsed })
    .map(({ text }) => text)
    .join("");

describe("commandLabelParts", () => {
  it("keeps the command as the only mono subject", () => {
    expect(commandLabelParts({ output: output(), elapsed: "12s" })).toStrictEqual([
      { text: "Ran ", kind: "text" },
      { text: "pnpm test", kind: "subject" },
      { text: " in 12s.", kind: "text" },
    ]);
  });

  it("puts a multi-line command on one line in the subject", () => {
    const [, subject] = commandLabelParts({
      output: output({ command: "pnpm install\n  && pnpm test" }),
      elapsed: "12s",
    });

    expect(subject).toStrictEqual({ text: "pnpm install && pnpm test", kind: "subject" });
  });

  it("names every state with the time it took", () => {
    expect(labelOf({ status: "running" }, "3s")).toBe("Running pnpm test for 3s…");
    expect(labelOf({ status: "queued" }, "3s")).toBe("Running pnpm test for 3s…");
    expect(labelOf({ status: "failed" }, "12s")).toBe("Failed to run pnpm test after 12s.");
    expect(labelOf({ status: "cancelled" }, "12s")).toBe("Stopped pnpm test after 12s.");
    expect(labelOf({ status: "timedOut" }, "12s")).toBe("Timed out running pnpm test after 12s.");
    expect(labelOf({ status: "lost" }, "12s")).toBe("Lost contact with pnpm test after 12s.");
    expect(labelOf({ status: "outputLimitExceeded" }, "12s")).toBe(
      "Stopped pnpm test after it exceeded the output limit.",
    );
  });

  it("drops the duration instead of claiming no time passed", () => {
    expect(labelOf({ status: "completed" }, undefined)).toBe("Ran pnpm test.");
    expect(labelOf({ status: "running" }, undefined)).toBe("Running pnpm test…");
    expect(labelOf({ status: "failed" }, undefined)).toBe("Failed to run pnpm test.");
    expect(labelOf({ status: "cancelled" }, undefined)).toBe("Stopped pnpm test.");
    expect(labelOf({ status: "timedOut" }, undefined)).toBe("Timed out running pnpm test.");
    expect(labelOf({ status: "lost" }, undefined)).toBe("Lost contact with pnpm test.");
  });
});

describe("commandElapsedMs", () => {
  const nowMs = Date.parse("2026-09-30T12:00:30.000Z");

  it("measures a finished command from start to finish", () => {
    expect(commandElapsedMs({ output: output(), nowMs })).toBe(12_000);
  });

  it("counts a running command up to now", () => {
    expect(commandElapsedMs({ output: output({ finishedAt: undefined }), nowMs })).toBe(30_000);
  });

  it("has no duration when the command was never timed", () => {
    expect(
      commandElapsedMs({ output: output({ startedAt: EPOCH, finishedAt: EPOCH }), nowMs }),
    ).toBeUndefined();
    expect(
      commandElapsedMs({ output: output({ startedAt: "not a date" }), nowMs }),
    ).toBeUndefined();
  });
});

describe("streamedCommandStatus", () => {
  it("reads the task row's status and treats anything unknown as running", () => {
    expect(streamedCommandStatus("Completed")).toBe("completed");
    expect(streamedCommandStatus("OutputLimitExceeded")).toBe("outputLimitExceeded");
    expect(streamedCommandStatus("TimedOut")).toBe("timedOut");
    expect(streamedCommandStatus("Queued")).toBe("queued");
    expect(streamedCommandStatus("Running")).toBe("running");
    expect(streamedCommandStatus("Paused")).toBe("running");
  });
});
