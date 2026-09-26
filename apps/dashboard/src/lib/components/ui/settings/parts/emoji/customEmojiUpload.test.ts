import { CUSTOM_EMOJI_MAX_BYTES } from "@reintersect/effect/imageVariants";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  CUSTOM_EMOJI_RATE_LIMITED_LINE,
  CUSTOM_EMOJI_UPLOAD_FAILED_LINE,
  customEmojiUploadFailureLine,
  customEmojiUploadPayload,
  validateCustomEmojiFile,
} from "./customEmojiUpload";

const failure = (error: Record<string, unknown>) => ({
  _tag: "EffectQueryFailure",
  failure: error,
});

describe("validateCustomEmojiFile", () => {
  it.each(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"])(
    "accepts %s within the size limit",
    (type) => {
      expect(validateCustomEmojiFile({ type, size: CUSTOM_EMOJI_MAX_BYTES })).toStrictEqual(
        Option.none(),
      );
    },
  );

  it.each(["image/svg+xml", "image/heic", "application/pdf", ""])("rejects %s", (type) => {
    expect(validateCustomEmojiFile({ type, size: 10 })).toStrictEqual(
      Option.some("unsupportedType"),
    );
  });

  it("rejects images over 2 MB", () => {
    expect(
      validateCustomEmojiFile({ type: "image/png", size: CUSTOM_EMOJI_MAX_BYTES + 1 }),
    ).toStrictEqual(Option.some("tooLarge"));
  });
});

describe("customEmojiUploadFailureLine", () => {
  it("names a taken name", () => {
    expect(
      customEmojiUploadFailureLine(failure({ _tag: "CustomEmojiNameTakenError", message: "" })),
    ).toBe("That name is taken.");
  });

  it.each([
    ["format", "Use 2 to 32 lowercase letters, numbers, dashes, underscores, plus signs or dots."],
    ["reserved", "That's a standard emoji shortcode."],
  ])("explains an invalid %s name", (reason, line) => {
    expect(
      customEmojiUploadFailureLine(
        failure({ _tag: "CustomEmojiNameInvalidError", message: "", reason }),
      ),
    ).toBe(line);
  });

  it("asks the member to wait after the rate limit", () => {
    expect(customEmojiUploadFailureLine(failure({ _tag: "RateLimitError", message: "" }))).toBe(
      CUSTOM_EMOJI_RATE_LIMITED_LINE,
    );
  });

  it.each([
    failure({ _tag: "BadRequestError", message: "" }),
    { _tag: "EffectQueryDefect" },
    new Error("boom"),
  ])("falls back for anything else", (error) => {
    expect(customEmojiUploadFailureLine(error)).toBe(CUSTOM_EMOJI_UPLOAD_FAILED_LINE);
  });
});

describe("customEmojiUploadPayload", () => {
  const file = new File(["png"], "Party Goose.png", { type: "image/png" });

  it("sends the trimmed meaning", () => {
    const payload = customEmojiUploadPayload({
      file,
      name: "party-goose",
      meaning: "  Shipped and celebrating  ",
      teamId: null,
    });

    expect(payload.get("name")).toBe("party-goose");
    expect(payload.get("meaning")).toBe("Shipped and celebrating");
    expect(payload.has("teamId")).toBe(false);
    expect(payload.get("file")).toBeInstanceOf(File);
  });

  it.each(["", "   "])("leaves out a blank meaning %j", (meaning) => {
    const payload = customEmojiUploadPayload({ file, name: "party-goose", meaning, teamId: null });

    expect(payload.has("meaning")).toBe(false);
  });

  it("scopes the upload to a circle", () => {
    const payload = customEmojiUploadPayload({
      file,
      name: "party-goose",
      meaning: "",
      teamId: "team-design",
    });

    expect(payload.get("teamId")).toBe("team-design");
  });
});
