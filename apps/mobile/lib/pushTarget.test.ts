/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { pushTargetUrl } from "./pushTarget";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../packages/effect/src/schema/activityLinkPath"),
);

const REDIRECT = "https://app.reintersect.com/circles/general/conversation/post-1#reply-1";

describe("pushTargetUrl", () => {
  it("opens Activity at the push's subject and focus", () => {
    expect(
      pushTargetUrl({
        redirectUrl: REDIRECT,
        activitySubjectKey: "conversation:post-1",
        activityFocus: "o:status:change-1",
      }),
    ).toBe("/activity?subject=conversation%3Apost-1&focus=o%3Astatus%3Achange-1&from=push");
    expect(pushTargetUrl({ redirectUrl: REDIRECT, activitySubjectKey: "dm:member-2" })).toBe(
      "/activity?subject=dm%3Amember-2&from=push",
    );
  });

  it("keeps the redirect for a push that isn't an Activity push", () => {
    expect(pushTargetUrl({ redirectUrl: REDIRECT })).toBe(REDIRECT);
    expect(pushTargetUrl({ redirectUrl: REDIRECT, activitySubjectKey: "" })).toBe(REDIRECT);
    expect(pushTargetUrl({})).toBeUndefined();
  });
});
