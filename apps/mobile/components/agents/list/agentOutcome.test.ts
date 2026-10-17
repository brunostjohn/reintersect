/// <reference types="jest" />

import { agentOutcome } from "./agentOutcome";
import { outcomeLine } from "./outcomeLine";

const BASE = { hasError: false, messageCount: 4 };

const repository = (pullRequestState: string | null) => ({
  owner: "reintersect",
  name: "reintersect",
  pullRequestNumber: 1712,
  pullRequestState,
  pullRequestUrl: "https://github.com/reintersect/reintersect/pull/1712",
});

describe("agentOutcome", () => {
  it("names the step a running agent is on", () => {
    const conversation = {
      ...BASE,
      todos: [
        { id: "a", title: "Reproduce", status: "completed" as const },
        { id: "b", title: "Pin the clock", status: "in_progress" as const },
      ],
    };

    expect(agentOutcome({ conversation, generating: true })).toEqual({
      kind: "running",
      step: "Pin the clock",
    });
  });

  it("puts a failure ahead of a pull request", () => {
    const conversation = {
      ...BASE,
      hasError: true,
      codingSandbox: { repositories: [repository("open")] },
      summaries: [{ summary: "The docs build failed." }],
    };

    expect(agentOutcome({ conversation, generating: false })).toEqual({
      kind: "failed",
      detail: "The docs build failed.",
    });
  });

  it("leads with the pull request and normalises its state", () => {
    const conversation = { ...BASE, codingSandbox: { repositories: [repository("MERGED")] } };

    expect(agentOutcome({ conversation, generating: false })).toMatchObject({
      kind: "pullRequest",
      number: 1712,
      repository: "reintersect/reintersect",
      state: "merged",
    });
  });

  it("falls back from summary to steps to messages", () => {
    expect(
      agentOutcome({
        conversation: { ...BASE, summaries: [{ summary: "Wrote it." }] },
        generating: false,
      }),
    ).toEqual({ kind: "summary", text: "Wrote it." });
    expect(
      agentOutcome({
        conversation: {
          ...BASE,
          todos: [
            { id: "a", title: "Write", status: "completed" as const },
            { id: "b", title: "Ship", status: "pending" as const },
          ],
        },
        generating: false,
      }),
    ).toEqual({ kind: "steps", done: 1, total: 2 });
    expect(agentOutcome({ conversation: BASE, generating: false })).toEqual({
      kind: "messages",
      count: 4,
    });
  });
});

describe("outcomeLine", () => {
  it("writes the line under the title for every outcome", () => {
    expect(outcomeLine({ kind: "running", step: null })).toBe("Working");
    expect(outcomeLine({ kind: "running", step: "Pin the clock" })).toBe("Working: Pin the clock");
    expect(outcomeLine({ kind: "failed", detail: null })).toBe("Last reply failed");
    expect(
      outcomeLine({
        kind: "pullRequest",
        number: 1712,
        repository: "reintersect/reintersect",
        state: "open",
        url: null,
      }),
    ).toBe("Opened PR #1712 in reintersect/reintersect");
    expect(outcomeLine({ kind: "summary", text: "Wrote it." })).toBe("Wrote it.");
    expect(outcomeLine({ kind: "messages", count: 1 })).toBe("1 message");
  });
});
