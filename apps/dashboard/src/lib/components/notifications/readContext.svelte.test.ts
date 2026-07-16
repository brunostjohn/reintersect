import { NotificationKeys } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import { NotificationReadContext } from "./readContext.svelte";

describe("NotificationReadContext", () => {
  it("recognizes notifications for the active read key", () => {
    const context = new NotificationReadContext();
    const activePost = NotificationKeys.post("post-1");
    const otherPost = NotificationKeys.post("post-2");

    context.setActiveReadKey(activePost);

    expect(context.isReading([activePost])).toBe(true);
    expect(context.isReading([otherPost])).toBe(false);
  });

  it("only clears the read key that is currently active", () => {
    const context = new NotificationReadContext();
    const activePost = NotificationKeys.post("post-1");

    context.setActiveReadKey(activePost);
    context.clearActiveReadKey(NotificationKeys.post("post-2"));
    expect(context.activeReadKey).toBe(activePost);

    context.clearActiveReadKey(activePost);
    expect(context.activeReadKey).toBeUndefined();
  });
});
