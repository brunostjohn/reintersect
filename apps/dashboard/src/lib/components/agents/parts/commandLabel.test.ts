import { projectItemPreview } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "vitest";
import { commandLabel } from "./commandLabel";

const HEREDOC = [
  "python - <<'EOF'",
  ...Array.from(
    { length: 24 },
    (_, line) => `    print("checking module ${line} for the cache eviction regression")`,
  ),
  "EOF",
].join("\n");

const slimCommand = (command: string) => {
  const preview = projectItemPreview({
    partIndex: 0,
    stepIndex: 0,
    segmentAnchor: 0,
    hidden: false,
    part: {
      type: "tool-RunCommand",
      toolCallId: "command",
      state: "output-available",
      input: { command },
      output: {
        commandId: "command-1",
        command,
        status: "completed",
        startedAt: "2026-08-29T18:00:00.000Z",
        exitCode: 0,
      },
    },
  });
  const output = "output" in preview ? preview.output : undefined;

  return typeof output?.command === "string" ? output.command : "";
};

describe("commandLabel", () => {
  it("puts a short command on one line as it is", () => {
    expect(commandLabel("pnpm test")).toBe("pnpm test");
    expect(commandLabel("  pnpm install\n  && pnpm test  ")).toBe("pnpm install && pnpm test");
  });

  it("caps a long multi-line command on one line with an ellipsis", () => {
    const label = commandLabel(HEREDOC);

    expect(label).not.toContain("\n");
    expect(label.length).toBeLessThanOrEqual(200);
    expect(label.endsWith("…")).toBe(true);
    expect(label.startsWith("python - <<'EOF' print(")).toBe(true);
  });

  it("labels the slim preview of a long command exactly like the full command", () => {
    const slim = slimCommand(HEREDOC);

    expect(slim).not.toBe(HEREDOC);
    expect(commandLabel(slim)).toBe(commandLabel(HEREDOC));
  });
});
