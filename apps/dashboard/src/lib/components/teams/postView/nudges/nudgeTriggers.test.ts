import { describe, expect, it } from "vitest";
import {
  commenterSentence,
  decideNudgeBody,
  MIN_DISCUSSION_COMMENTERS,
  MIN_DISCUSSION_REPLIES,
  type NudgeSignals,
  resolveNudge,
  SEASONED_MEMBER_AGE_MS,
} from "./nudgeTriggers";

const baseSignals = (overrides: Partial<NudgeSignals> = {}): NudgeSignals => ({
  decisionsEnabled: true,
  decided: false,
  pending: false,
  failed: false,
  hasLatestRun: false,
  commentCount: MIN_DISCUSSION_REPLIES,
  topCommenterCount: MIN_DISCUSSION_COMMENTERS,
  executeEnabled: true,
  hasExecutionOnPost: false,
  activationReady: true,
  hasResolvedEver: false,
  hasExecutedEver: false,
  memberAgeMs: 0,
  workspaceHasDecision: false,
  workspaceHasExecution: false,
  dismissedDecide: false,
  dismissedExecute: false,
  unpromotedApp: false,
  ...overrides,
});

describe("resolveNudge", () => {
  it("nudges a busy undecided conversation towards a decision", () => {
    expect(resolveNudge(baseSignals())).toBe("decide");
  });

  it("stays quiet on an app conversation nobody has moved into the circle", () => {
    expect(resolveNudge(baseSignals({ unpromotedApp: true }))).toBeNull();
    expect(resolveNudge(baseSignals({ unpromotedApp: true, decided: true }))).toBeNull();
  });

  it("stays quiet until activation is ready", () => {
    expect(resolveNudge(baseSignals({ activationReady: false }))).toBeNull();
    expect(resolveNudge(baseSignals({ activationReady: false, decided: true }))).toBeNull();
  });

  it("waits for enough replies and enough voices", () => {
    expect(resolveNudge(baseSignals({ commentCount: MIN_DISCUSSION_REPLIES - 1 }))).toBeNull();
    expect(
      resolveNudge(baseSignals({ topCommenterCount: MIN_DISCUSSION_COMMENTERS - 1 })),
    ).toBeNull();
  });

  it("leaves people who have resolved before alone", () => {
    expect(resolveNudge(baseSignals({ hasResolvedEver: true }))).toBeNull();
  });

  it("respects a dismissed decide nudge", () => {
    expect(resolveNudge(baseSignals({ dismissedDecide: true }))).toBeNull();
  });

  it("stays quiet while a decision is running, failed, or already attempted", () => {
    expect(resolveNudge(baseSignals({ pending: true }))).toBeNull();
    expect(resolveNudge(baseSignals({ failed: true }))).toBeNull();
    expect(resolveNudge(baseSignals({ hasLatestRun: true }))).toBeNull();
  });

  it("nudges a decided conversation towards execution", () => {
    expect(resolveNudge(baseSignals({ decided: true }))).toBe("execute");
  });

  it("stays quiet once the post already has an execution", () => {
    expect(resolveNudge(baseSignals({ decided: true, hasExecutionOnPost: true }))).toBeNull();
  });

  it("leaves people who have executed before alone", () => {
    expect(resolveNudge(baseSignals({ decided: true, hasExecutedEver: true }))).toBeNull();
  });

  it("respects a dismissed execute nudge", () => {
    expect(resolveNudge(baseSignals({ decided: true, dismissedExecute: true }))).toBeNull();
  });

  it("stays quiet when execution is unavailable", () => {
    expect(resolveNudge(baseSignals({ decided: true, executeEnabled: false }))).toBeNull();
  });
});

describe("commenterSentence", () => {
  it("speaks to the only commenter", () => {
    expect(commenterSentence({ names: [], includesMe: true })).toBe("You've replied.");
  });

  it("falls back when nobody can be named", () => {
    expect(commenterSentence({ names: [], includesMe: false })).toBe("A few people have replied.");
  });

  it("names one other commenter", () => {
    expect(commenterSentence({ names: ["Ana"], includesMe: false })).toBe("Ana has replied.");
    expect(commenterSentence({ names: ["Ana"], includesMe: true })).toBe(
      "Ana and you have replied.",
    );
  });

  it("names two other commenters", () => {
    expect(commenterSentence({ names: ["Ana", "Sam"], includesMe: false })).toBe(
      "Ana and Sam have replied.",
    );
    expect(commenterSentence({ names: ["Ana", "Sam"], includesMe: true })).toBe(
      "Ana, Sam and you have replied.",
    );
  });

  it("keeps the list open past two other commenters", () => {
    expect(commenterSentence({ names: ["Ana", "Sam", "Ines"], includesMe: false })).toBe(
      "Ana, Sam and others have replied.",
    );
    expect(commenterSentence({ names: ["Ana", "Sam", "Ines"], includesMe: true })).toBe(
      "Ana, Sam and others have replied.",
    );
  });

  it("trims names and drops empty ones before counting", () => {
    expect(commenterSentence({ names: ["  Ana  ", "   ", ""], includesMe: false })).toBe(
      "Ana has replied.",
    );
    expect(commenterSentence({ names: [" ", "\t"], includesMe: true })).toBe("You've replied.");
    expect(commenterSentence({ names: [" Ana ", "", " Sam "], includesMe: true })).toBe(
      "Ana, Sam and you have replied.",
    );
  });
});

describe("decideNudgeBody", () => {
  it("follows the commenter sentence with the reason to resolve", () => {
    expect(decideNudgeBody({ names: ["Ana"], includesMe: true })).toBe(
      "Ana and you have replied. Resolve this conversation to record the decision and its reasoning.",
    );
  });
});

describe("settled workspaces", () => {
  const twoWeeksAndADay = SEASONED_MEMBER_AGE_MS + 24 * 60 * 60 * 1000;

  it("stays quiet for a seasoned member once the workspace has decided", () => {
    expect(
      resolveNudge(baseSignals({ memberAgeMs: twoWeeksAndADay, workspaceHasDecision: true })),
    ).toBeNull();
  });

  it("stays quiet for a seasoned member once the workspace has executed", () => {
    expect(
      resolveNudge(
        baseSignals({ decided: true, memberAgeMs: twoWeeksAndADay, workspaceHasExecution: true }),
      ),
    ).toBeNull();
  });

  it("still nudges a seasoned member in a workspace that has never decided or executed", () => {
    expect(resolveNudge(baseSignals({ memberAgeMs: twoWeeksAndADay }))).toBe("decide");
  });

  it("still nudges a new member in a workspace that already decides", () => {
    expect(
      resolveNudge(
        baseSignals({ memberAgeMs: SEASONED_MEMBER_AGE_MS, workspaceHasDecision: true }),
      ),
    ).toBe("decide");
  });
});
