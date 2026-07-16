import { describe, expect, it } from "vitest";
import { toAppPath } from "./notificationNavigation";

const ORIGIN = "http://localhost:5173";

describe("toAppPath", () => {
  it("converts backend notification URLs to local app paths", () => {
    expect(
      toAppPath(
        "https://app.reintersect.com/circles/general/conversation/post-1?tab=all#reply-1",
        ORIGIN,
      ),
    ).toBe("/circles/general/conversation/post-1?tab=all#reply-1");
  });
});
