import { describe, expect, it } from "@effect/vitest";
import { decodeActivityLinkFocus } from "./activityLink";
import { activityLinkPath, encodeActivityLinkFocusOrNull } from "./activityLinkPath";

const paramsOf = (path: string) => new URL(path, "https://app.test").searchParams;

describe("activityLinkPath", () => {
  it("links to the subject with its origin and no focus", () => {
    expect(
      activityLinkPath({ subjectKey: "conversation:post-1", focus: null, from: "home_brief" }),
    ).toBe("/activity?subject=conversation%3Apost-1&from=home_brief");
  });

  it("carries an encoded focus that decodes back unchanged", () => {
    const focus = { _tag: "occurrence" as const, occurrenceKey: "status:change-1:agreed" };
    const path = activityLinkPath({
      subjectKey: "conversation:post-1",
      focus: encodeActivityLinkFocusOrNull(focus),
      from: "push",
    });

    expect(path.startsWith("/activity?")).toBe(true);
    expect(paramsOf(path).get("subject")).toBe("conversation:post-1");
    expect(paramsOf(path).get("from")).toBe("push");
    expect(decodeActivityLinkFocus(paramsOf(path).get("focus"))).toEqual(
      expect.objectContaining({ value: focus }),
    );
  });

  it("treats a missing focus as none", () => {
    expect(encodeActivityLinkFocusOrNull(undefined)).toBeNull();
    expect(encodeActivityLinkFocusOrNull(null)).toBeNull();
  });
});
