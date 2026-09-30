import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  buildCallRequestPrompt,
  CALL_REQUEST_DECLINED,
  CALL_REQUEST_TASK_MAX_CHARS,
  parseCallRequestTask,
} from "./callRequest";

describe("buildCallRequestPrompt", () => {
  it("puts the request before the lines and flattens each line", () => {
    const prompt = buildCallRequestPrompt({
      request: "Can we get the Q2 numbers before we decide?",
      lines: ["We're deciding on pricing.", "Line with\na break"],
    });

    expect(prompt).toContain("Request: Can we get the Q2 numbers before we decide?");
    expect(prompt).toContain("Lines:\n- We're deciding on pricing.\n- Line with a break");
    expect(prompt.indexOf("Request:")).toBeLessThan(prompt.indexOf("Lines:"));
    expect(prompt).toContain(CALL_REQUEST_DECLINED);
  });

  it("never uses an em dash or an en dash", () => {
    expect(buildCallRequestPrompt({ request: "", lines: [] })).not.toMatch(/[\u2013\u2014]/);
  });
});

describe("parseCallRequestTask", () => {
  it("reads the task after the prefix", () => {
    expect(parseCallRequestTask("TASK: Get the Q2 numbers.")).toStrictEqual(
      Option.some("Get the Q2 numbers"),
    );
    expect(parseCallRequestTask('\n  task: "Find the pricing draft"\nextra')).toStrictEqual(
      Option.some("Find the pricing draft"),
    );
  });

  it("reads no task from a decline, an empty task or a stray reply", () => {
    expect(parseCallRequestTask(CALL_REQUEST_DECLINED)).toStrictEqual(Option.none());
    expect(parseCallRequestTask("TASK:   ")).toStrictEqual(Option.none());
    expect(parseCallRequestTask("Sure, I can look that up.")).toStrictEqual(Option.none());
  });

  it("cuts a long task at a word boundary inside the limit", () => {
    const task = Option.getOrThrow(
      parseCallRequestTask(`TASK: ${"Pull the revenue numbers ".repeat(6)}`),
    );

    expect(task.length).toBeLessThanOrEqual(CALL_REQUEST_TASK_MAX_CHARS);
    expect(task.endsWith(" ")).toBe(false);
    expect(task.startsWith("Pull the revenue numbers")).toBe(true);
  });
});
