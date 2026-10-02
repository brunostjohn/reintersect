import type { AgentCodingCommandState } from "@reintersect/database/zero";
import { PANEL_TAB_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { describe, expect, it } from "vitest";
import { canAttachCommandTerminal, commandTerminalTitle } from "./commandTerminal";

const FINISHED_STATES: ReadonlyArray<AgentCodingCommandState> = [
  "Queued",
  "Completed",
  "Failed",
  "Cancelled",
  "TimedOut",
  "OutputLimitExceeded",
  "Lost",
];

describe("canAttachCommandTerminal", () => {
  it("attaches to an interactive command that is still running", () => {
    expect(canAttachCommandTerminal({ interactive: true, state: "Running" })).toBe(true);
  });

  it("never attaches to a command without a terminal", () => {
    expect(canAttachCommandTerminal({ interactive: false, state: "Running" })).toBe(false);
  });

  it.each(FINISHED_STATES)("does not attach to an interactive command that is %s", (state) => {
    expect(canAttachCommandTerminal({ interactive: true, state })).toBe(false);
  });
});

describe("commandTerminalTitle", () => {
  it("titles the tab with the command on one line", () => {
    expect(commandTerminalTitle("  python3 \\\n  -i scripts/inspect.py ")).toBe(
      "python3 \\ -i scripts/inspect.py",
    );
  });

  it("truncates a long command to the tab title limit", () => {
    const title = commandTerminalTitle(`pnpm exec ${"x".repeat(100)}`);

    expect(title).toHaveLength(PANEL_TAB_TITLE_MAX_LENGTH);
    expect(title.startsWith("pnpm exec xxx")).toBe(true);
    expect(title.endsWith("…")).toBe(true);
  });
});
