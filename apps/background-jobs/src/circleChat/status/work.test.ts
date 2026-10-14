import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { workStateChange, workStatusEvent } from "#circleChat/status/work";

const PR = "github:pr:reintersect/reintersect#2118";
const ISSUE = "linear:issue:REI-927";

const pullRequest = (state: string | null, merged = false) => ({
  state,
  details: { _tag: "github", kind: "pull_request", merged },
});

const linearIssue = (stateType: string) => ({
  state: "In Progress",
  details: { _tag: "linear", kind: "issue", stateType },
});

describe("workStatusEvent", () => {
  it("maps pull request states and treats a merged flag as merged", () => {
    expect(workStatusEvent(PR, pullRequest("open"))).toEqual(
      Option.some({ _tag: "PullRequest", reference: PR, state: "open" }),
    );
    expect(workStatusEvent(PR, pullRequest("closed", true))).toEqual(
      Option.some({ _tag: "PullRequest", reference: PR, state: "merged" }),
    );
    expect(workStatusEvent(PR, pullRequest("draft"))).toEqual(Option.none());
  });

  it("maps Linear issues by state type, not the team's state name", () => {
    expect(workStatusEvent(ISSUE, linearIssue("started"))).toEqual(
      Option.some({ _tag: "Linear", reference: ISSUE, state: "in_progress" }),
    );
    expect(workStatusEvent(ISSUE, linearIssue("completed"))).toEqual(
      Option.some({ _tag: "Linear", reference: ISSUE, state: "done" }),
    );
    expect(workStatusEvent(ISSUE, linearIssue("duplicate"))).toEqual(
      Option.some({ _tag: "Linear", reference: ISSUE, state: "canceled" }),
    );
    expect(workStatusEvent(ISSUE, linearIssue("backlog"))).toEqual(Option.none());
  });

  it("ignores resources that aren't pull requests or Linear issues", () => {
    expect(workStatusEvent("github:issue:reintersect/reintersect#1", pullRequest("open"))).toEqual(
      Option.none(),
    );
  });
});

describe("workStateChange", () => {
  it("reports a transition once", () => {
    expect(
      workStateChange({
        externalRef: PR,
        previous: Option.some(pullRequest("open")),
        next: pullRequest("closed", true),
      }),
    ).toEqual(Option.some({ _tag: "PullRequest", reference: PR, state: "merged" }));
    expect(
      workStateChange({
        externalRef: PR,
        previous: Option.some(pullRequest("merged", true)),
        next: pullRequest("merged", true),
      }),
    ).toEqual(Option.none());
  });

  it("treats a first sync as work starting, never as work finishing", () => {
    expect(
      workStateChange({ externalRef: PR, previous: Option.none(), next: pullRequest("open") }),
    ).toEqual(Option.some({ _tag: "PullRequest", reference: PR, state: "open" }));
    expect(
      workStateChange({
        externalRef: PR,
        previous: Option.some(pullRequest(null)),
        next: pullRequest("closed", true),
      }),
    ).toEqual(Option.none());
  });

  it("finishes a Linear issue that moved straight from Todo to Done", () => {
    expect(
      workStateChange({
        externalRef: ISSUE,
        previous: Option.some(linearIssue("unstarted")),
        next: linearIssue("completed"),
      }),
    ).toEqual(Option.some({ _tag: "Linear", reference: ISSUE, state: "done" }));
  });
});
