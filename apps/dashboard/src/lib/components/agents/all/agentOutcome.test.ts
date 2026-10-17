import { describe, expect, it } from "vitest";
import { agentOutcome } from "./agentOutcome";

const BASE = { hasError: false, messageCount: 4, todos: null };

const repository = (pullRequestState: string | null) => ({
  owner: "reintersect",
  name: "reintersect",
  pullRequestNumber: 1712,
  pullRequestState,
  pullRequestUrl: "https://github.com/reintersect/reintersect/pull/1712",
});

describe("agentOutcome", () => {
  it("puts a pending approval ahead of the running step", () => {
    expect(agentOutcome({ conversation: BASE, waiting: true, generating: true })).toEqual({
      kind: "waiting",
    });
  });

  it("names the step a running agent is on", () => {
    const conversation = {
      ...BASE,
      todos: [
        { id: "a", title: "Reproduce", status: "completed" as const },
        { id: "b", title: "Pin the clock", status: "in_progress" as const },
      ],
    };

    expect(agentOutcome({ conversation, waiting: false, generating: true })).toEqual({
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

    expect(agentOutcome({ conversation, waiting: false, generating: false })).toEqual({
      kind: "failed",
      detail: "The docs build failed.",
    });
  });

  it("leads with the pull request and normalises its state", () => {
    const conversation = { ...BASE, codingSandbox: { repositories: [repository("MERGED")] } };

    expect(agentOutcome({ conversation, waiting: false, generating: false })).toMatchObject({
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
        waiting: false,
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
        waiting: false,
        generating: false,
      }),
    ).toEqual({ kind: "steps", done: 1, total: 2 });
    expect(agentOutcome({ conversation: BASE, waiting: false, generating: false })).toEqual({
      kind: "messages",
      count: 4,
    });
  });
});
