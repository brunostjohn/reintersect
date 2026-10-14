import type { BriefRunFacts } from "#home/briefOutcome";
import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import { BRIEF_OUTCOME_LINE_MAX, briefRunFailed, briefRunOutcomeLine } from "#home/briefOutcome";

const NOTHING: BriefRunFacts = {
  hasError: false,
  summaries: [],
  codingSandbox: null,
  declared: null,
};

const PULL_REQUEST = { number: "12", repository: "reintersect/api" };

const repository = (pullRequestNumber: number | null, pullRequestState: string | null) => ({
  owner: "reintersect",
  name: "api",
  pullRequestNumber,
  pullRequestState,
});

const withPullRequest = (state: string | null): BriefRunFacts => ({
  ...NOTHING,
  codingSandbox: { repositories: [repository(null, null), repository(12, state)] },
});

describe("briefRunOutcomeLine", () => {
  it("has nothing to say when the run stored no outcome", () => {
    expect(briefRunOutcomeLine(NOTHING)).toBeNull();
    expect(
      briefRunOutcomeLine({
        ...NOTHING,
        codingSandbox: { repositories: [repository(null, null)] },
      }),
    ).toBeNull();
    expect(briefRunOutcomeLine({ ...NOTHING, summaries: [{ summary: "  \n " }] })).toBeNull();
  });

  it("says the pull request line the agent list shows, by its state", () => {
    expect(briefRunOutcomeLine(withPullRequest("open"))).toBe(
      `${m.agents_all_outcome_pr_open(PULL_REQUEST)}.`,
    );
    expect(briefRunOutcomeLine(withPullRequest(null))).toBe(
      `${m.agents_all_outcome_pr_open(PULL_REQUEST)}.`,
    );
    expect(briefRunOutcomeLine(withPullRequest("MERGED"))).toBe(
      `${m.agents_all_outcome_pr_merged(PULL_REQUEST)}.`,
    );
    expect(briefRunOutcomeLine(withPullRequest("closed"))).toBe(
      `${m.agents_all_outcome_pr_closed(PULL_REQUEST)}.`,
    );
  });

  it("prefers the pull request, then the listed summary, then the run's declared outcome", () => {
    const declared = { kind: "complete" as const, sentence: "Filed three Linear issues." };
    const summaries = [{ summary: "Drafted the launch plan" }];

    expect(briefRunOutcomeLine({ ...withPullRequest("open"), summaries, declared })).toBe(
      `${m.agents_all_outcome_pr_open(PULL_REQUEST)}.`,
    );
    expect(briefRunOutcomeLine({ ...NOTHING, summaries, declared })).toBe(
      "Drafted the launch plan.",
    );
    expect(briefRunOutcomeLine({ ...NOTHING, declared })).toBe("Filed three Linear issues.");
  });

  it("gives a failed run its summary or its declared reason, never a success line", () => {
    const reason = { kind: "failed" as const, sentence: "Lost access to Linear." };
    const done = { kind: "complete" as const, sentence: "Filed three Linear issues." };

    expect(briefRunFailed({ ...NOTHING, declared: reason })).toBe(true);
    expect(briefRunFailed({ ...NOTHING, hasError: true })).toBe(true);
    expect(briefRunFailed({ ...NOTHING, declared: done })).toBe(false);
    expect(briefRunOutcomeLine({ ...withPullRequest("open"), declared: reason })).toBe(
      "Lost access to Linear.",
    );
    expect(
      briefRunOutcomeLine({ ...withPullRequest("open"), hasError: true, declared: done }),
    ).toBeNull();
    expect(
      briefRunOutcomeLine({
        ...NOTHING,
        hasError: true,
        summaries: [{ summary: "Stopped at the rate limit" }],
        declared: reason,
      }),
    ).toBe("Stopped at the rate limit.");
  });

  it("collapses whitespace and caps a long line", () => {
    const long = "x".repeat(BRIEF_OUTCOME_LINE_MAX * 2);
    const line = briefRunOutcomeLine({ ...NOTHING, summaries: [{ summary: long }] });

    expect(briefRunOutcomeLine({ ...NOTHING, summaries: [{ summary: " Two\n\nlines?  " }] })).toBe(
      "Two lines?",
    );
    expect(line).toHaveLength(BRIEF_OUTCOME_LINE_MAX);
    expect(line?.endsWith("…")).toBe(true);
    expect(line?.startsWith("xxx")).toBe(true);
  });
});
