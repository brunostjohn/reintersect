import { describe, expect, it } from "vitest";
import { TARGETS } from "$lib/components/replica/targets";
import { PRODUCT_MESSAGES } from "$lib/story/fixtures";
import { AGENT_TIMELINE } from "./timeline";

describe("agent timeline", () => {
  it("frames the pull request message on phones and the composer on desktop", () => {
    const { camera } = AGENT_TIMELINE.frameAt(AGENT_TIMELINE.durationMs);

    expect(camera.target).toBe(TARGETS.composer);
    expect(camera.compactTarget).toBe(TARGETS.message(PRODUCT_MESSAGES.done.id));
  });
});
