/// <reference types="jest" />

import { Eye, TriangleAlert } from "lucide-react-native";
import { activityIcon, activityTitle } from "./agentActivityMeta";

const waitForVideo = (state: string, output?: unknown) =>
  activityTitle({ name: "WaitForVideo", input: { assetId: "asset-video" }, output, state });

describe("WaitForVideo activity", () => {
  it("waits for the video while it runs", () => {
    expect(waitForVideo("input-available")).toBe("Waiting for a video");
    expect(activityIcon("WaitForVideo", "input-available")).toBe(Eye);
  });

  it("names the watched video once it is ready", () => {
    expect(waitForVideo("output-available", { assetId: "asset-video", fileName: "demo.mp4" })).toBe(
      "Watched demo.mp4",
    );
    expect(waitForVideo("output-available", {})).toBe("Watched a video");
  });

  it("never claims to have watched a video it couldn't see", () => {
    expect(waitForVideo("output-available", { status: "still_processing" })).toBe(
      "Waited for a video that's still processing",
    );
    expect(waitForVideo("output-available", { status: "failed" })).toBe(
      "Waited for a video that couldn't be processed",
    );
  });

  it("reports a failed or declined wait", () => {
    expect(waitForVideo("output-error")).toBe("Couldn't wait for the video.");
    expect(waitForVideo("output-denied")).toBe("You declined to wait for the video.");
    expect(activityIcon("WaitForVideo", "output-error")).toBe(TriangleAlert);
  });
});
