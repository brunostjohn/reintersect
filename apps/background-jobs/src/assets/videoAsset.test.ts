import { describe, expect, it } from "@effect/vitest";
import { transcriptViewStatus, videoViewStatus } from "#assets/videoAsset";

describe("videoViewStatus", () => {
  it.each([
    { status: "Uploading", expected: "processing" },
    { status: "Preparing", expected: "processing" },
    { status: "Ready", expected: "ready" },
    { status: "Errored", expected: "failed" },
  ] as const)("maps $status to $expected", ({ status, expected }) => {
    expect(videoViewStatus({ status })).toBe(expected);
  });
});

describe("transcriptViewStatus", () => {
  it.each([
    { status: "Ready", expected: "ready" },
    { status: "Pending", expected: "processing" },
    { status: "None", expected: "unavailable" },
    { status: "Failed", expected: "unavailable" },
  ] as const)("maps $status to $expected", ({ status, expected }) => {
    expect(transcriptViewStatus(status)).toBe(expected);
  });
});
