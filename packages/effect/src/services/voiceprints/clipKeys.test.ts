import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { isStoredVoiceClipKey, parseStoredVoiceClipKey, storedVoiceClipKey } from "./clipKeys";

const CREATED_AT_MS = Date.parse("2026-10-23T12:00:00.000Z");

describe("stored voice clip keys", () => {
  it("reads the workspace and upload time back from a minted key", () => {
    const clipKey = storedVoiceClipKey({ organizationId: "org-1", createdAtMs: CREATED_AT_MS });

    expect(isStoredVoiceClipKey(clipKey)).toBe(true);
    expect(parseStoredVoiceClipKey(clipKey)).toEqual(
      Option.some({ organizationId: "org-1", clipKey, createdAtMs: CREATED_AT_MS }),
    );
  });

  it("ignores keys that carry no upload time", () => {
    expect(parseStoredVoiceClipKey("voice/clips/org-1/not-a-ulid.wav")).toEqual(Option.none());
    expect(
      parseStoredVoiceClipKey("voice/clips/org-1/nested/01JAAAAAAAAAAAAAAAAAAAAAAA.wav"),
    ).toEqual(Option.none());
    expect(parseStoredVoiceClipKey("memo:clip-1")).toEqual(Option.none());
  });
});
