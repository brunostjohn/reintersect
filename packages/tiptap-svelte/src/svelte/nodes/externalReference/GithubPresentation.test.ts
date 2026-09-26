import { describe, expect, it } from "vitest";
import {
  githubActionState,
  githubDuration,
  githubElapsedDuration,
  githubIssueState,
  githubReferenceState,
  githubStepElapsedDuration,
} from "./GithubPresentation";
import { GITHUB_STORY_FILE, GITHUB_STORY_ISSUE, GITHUB_STORY_PR } from "./GithubStoryFixtures";

describe("GitHub reference presentation", () => {
  it("does not label queued or unknown actions as successful", () => {
    expect(githubActionState("queued", null)).toBe("queued");
    expect(githubActionState("completed", null)).toBe("Status unavailable");
    expect(githubActionState(null, null)).toBe("Status unavailable");
  });

  it("shows failures for timed-out and failed-to-start actions", () => {
    expect(githubActionState("completed", "failure")).toBe("Failed");
    expect(githubActionState("completed", "timed_out")).toBe("Failed");
    expect(githubActionState("completed", "startup_failure")).toBe("Failed");
    expect(githubActionState("in_progress", null)).toBe("Running");
  });

  it("prefers a closed or merged state over a retained draft flag", () => {
    expect(githubReferenceState({ ...GITHUB_STORY_PR, draft: true })).toBe("Draft");
    expect(githubReferenceState({ ...GITHUB_STORY_PR, draft: true, state: "closed" })).toBe(
      "Closed",
    );
    expect(githubReferenceState({ ...GITHUB_STORY_PR, draft: true, state: "merged" })).toBe(
      "Merged",
    );
  });

  it("names the reason an issue was closed and never borrows a pull request state", () => {
    expect(githubIssueState({ state: "open", stateReason: null })).toBe("Open");
    expect(githubIssueState({ state: "open", stateReason: "reopened" })).toBe("Open");
    expect(githubIssueState({ state: "closed", stateReason: null })).toBe("Closed");
    expect(githubIssueState({ state: "closed", stateReason: "completed" })).toBe("Closed");
    expect(githubIssueState({ state: "closed", stateReason: "not_planned" })).toBe("Not planned");
    expect(githubIssueState({ state: "closed", stateReason: "duplicate" })).toBe("Duplicate");
  });

  it("reads an issue and a file through the shared reference state", () => {
    expect(githubReferenceState(GITHUB_STORY_ISSUE)).toBe("Open");
    expect(
      githubReferenceState({
        ...GITHUB_STORY_ISSUE,
        state: "closed",
        stateReason: "not_planned",
      }),
    ).toBe("Not planned");
    expect(githubReferenceState(GITHUB_STORY_FILE)).toBe("File");
  });

  it("uses the local clock only for running actions with a valid start", () => {
    const now = Date.parse("2026-09-21T10:00:10Z");
    const action = { status: "in_progress", startedAt: "2026-09-21T10:00:00Z", durationMs: null };
    expect(githubElapsedDuration(action, now)).toBe(10_000);
    expect(githubElapsedDuration({ ...action, status: "completed", durationMs: 9000 }, now)).toBe(
      9000,
    );
    expect(githubElapsedDuration({ ...action, status: "queued" }, now)).toBeNull();
    expect(githubElapsedDuration({ ...action, startedAt: null }, now)).toBeNull();
    expect(githubElapsedDuration(action, now - 20_000)).toBe(0);
  });

  it("distinguishes unknown duration from zero and formats hour-long jobs", () => {
    expect(githubDuration(null)).toBeNull();
    expect(githubDuration(0)).toBe("0s");
    expect(githubDuration(58_999)).toBe("58s");
    expect(githubDuration(102_000)).toBe("1m 42s");
    expect(githubDuration(3_660_000)).toBe("1h 1m");
  });

  it("counts a running step from the end of the steps before it", () => {
    const now = Date.parse("2026-09-25T10:01:00.000Z");
    const job = {
      status: "in_progress",
      startedAt: "2026-09-25T10:00:00.000Z",
      durationMs: null,
      steps: [
        { status: "completed", durationMs: 15_000 },
        { status: "completed", durationMs: 5000 },
        { status: "in_progress", durationMs: null },
        { status: "queued", durationMs: null },
      ],
    };

    expect(githubStepElapsedDuration({ job, index: 2, now })).toBe(40_000);
    expect(githubStepElapsedDuration({ job, index: 0, now })).toBe(15_000);
    expect(githubStepElapsedDuration({ job, index: 3, now })).toBeNull();
    expect(
      githubStepElapsedDuration({ job: { ...job, startedAt: null }, index: 2, now }),
    ).toBeNull();
  });
});
