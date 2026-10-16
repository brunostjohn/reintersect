import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { workflowContextOf } from "./workflowContext";

const raw = {
  eventName: "pull_request",
  ref: "refs/pull/7/merge",
  sha: "0123456789abcdef0123456789abcdef01234567",
  repository: "acme/release-gate",
  workspace: "/workspace",
};

const HEAD_SHA = "fedcba9876543210fedcba9876543210fedcba98";

describe("workflowContextOf", () => {
  it("reads the default branch and the pull request's number, head commit and repository", () => {
    const context = workflowContextOf({
      ...raw,
      payload: {
        repository: { default_branch: "main" },
        pull_request: {
          number: 7,
          head: { sha: HEAD_SHA, repo: { full_name: "someone/release-gate" } },
        },
      },
    });

    expect(context.defaultBranch).toEqual(Option.some("main"));
    expect(context.pullRequest).toEqual(
      Option.some({
        number: 7,
        headSha: HEAD_SHA,
        headRepository: Option.some("someone/release-gate"),
      }),
    );
    expect(context.repository).toBe("acme/release-gate");
  });

  it("has no head repository when the fork was deleted", () => {
    const context = workflowContextOf({
      ...raw,
      payload: { pull_request: { number: 7, head: { sha: HEAD_SHA, repo: null } } },
    });

    expect(Option.map(context.pullRequest, ({ headRepository }) => headRepository)).toEqual(
      Option.some(Option.none()),
    );
  });

  it("leaves both empty when the payload doesn't carry them", () => {
    const context = workflowContextOf({ ...raw, payload: { pull_request: { number: "7" } } });

    expect(context.defaultBranch).toEqual(Option.none());
    expect(context.pullRequest).toEqual(Option.none());
  });
});
