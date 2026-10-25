import { VOICE_ALREADY_NAMED_ENTITY } from "@reintersect/zero/mutations";
import { describe, expect, it } from "vitest";
import { isVoiceAlreadyNamed } from "./voiceLabelErrors";

const alreadyNamed = {
  _tag: "AlreadyExistsException",
  message: "Someone already named this voice",
  entityName: VOICE_ALREADY_NAMED_ENTITY,
};

describe("isVoiceAlreadyNamed", () => {
  it("reads the server's already-named rejection, bare or wrapped in details", () => {
    expect(isVoiceAlreadyNamed(alreadyNamed)).toBe(true);
    expect(
      isVoiceAlreadyNamed({ type: "app", message: alreadyNamed.message, details: alreadyNamed }),
    ).toBe(true);
  });

  it("treats every other failure as a plain labelling failure", () => {
    expect(isVoiceAlreadyNamed({ ...alreadyNamed, entityName: "commentReaction" })).toBe(false);
    expect(isVoiceAlreadyNamed({ ...alreadyNamed, _tag: "NotAllowedException" })).toBe(false);
    expect(isVoiceAlreadyNamed({ type: "app", message: "The sync connection dropped" })).toBe(
      false,
    );
    expect(isVoiceAlreadyNamed(new Error("offline"))).toBe(false);
    expect(isVoiceAlreadyNamed(null)).toBe(false);
  });
});
