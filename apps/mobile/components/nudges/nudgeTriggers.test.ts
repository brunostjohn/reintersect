/// <reference types="jest" />

import type { NudgeSignals } from "./nudgeTriggers";
import { decideNudgeBody, resolveNudge, SEASONED_MEMBER_AGE_MS } from "./nudgeTriggers";

const discussion: NudgeSignals = {
  decisionsEnabled: true,
  decided: false,
  pending: false,
  failed: false,
  hasLatestRun: false,
  commentCount: 3,
  topCommenterCount: 2,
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
};

it("suggests deciding an active discussion for someone who has never resolved", () => {
  expect(resolveNudge(discussion)).toBe("decide");
});

it("suggests executing once the conversation is decided", () => {
  expect(resolveNudge({ ...discussion, decided: true })).toBe("execute");
});

it.each([
  ["activation queries are still loading", { activationReady: false }],
  ["the decide nudge was dismissed", { dismissedDecide: true }],
  ["the conversation is too quiet", { commentCount: 1 }],
  ["the conversation is an unpromoted app stream", { unpromotedApp: true }],
  [
    "the member is settled in a workspace that already decides",
    { memberAgeMs: SEASONED_MEMBER_AGE_MS + 1, workspaceHasDecision: true },
  ],
] as const)("stays quiet when %s", (_, overrides) => {
  expect(resolveNudge({ ...discussion, ...overrides })).toBeNull();
});

it("names the other commenters in the decide body", () => {
  expect(decideNudgeBody({ names: ["Ada"], includesMe: true })).toContain("Ada and you");
});
