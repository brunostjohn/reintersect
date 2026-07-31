import { HttpApiSchema } from "@effect/platform";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ReintersectApiAssetError,
  ReintersectApiAuthenticationError,
  ReintersectApiCircleMentionUnavailableError,
  ReintersectApiDocumentError,
  ReintersectApiInvalidAssetReferenceError,
  ReintersectApiInvalidDocumentError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiKeyMissingError,
  ReintersectApiMentionUnavailableError,
  ReintersectApiServiceError,
  ReintersectApiUnknownError,
  ReintersectApiUnsafeLinkError,
  ReintersectApiUploadFailedError,
} from "./errors";

describe("Reintersect API error categories", () => {
  it("contains only the compact MVP leaves", () => {
    expect(ReintersectApiAuthenticationError.members).toContain(ReintersectApiKeyMissingError);
    expect(ReintersectApiDocumentError.members).toEqual([
      ReintersectApiInvalidDocumentError,
      ReintersectApiMentionUnavailableError,
      ReintersectApiCircleMentionUnavailableError,
      ReintersectApiInvalidEmojiNameError,
      ReintersectApiUnsafeLinkError,
      ReintersectApiInvalidAssetReferenceError,
    ]);
    expect(ReintersectApiAssetError.members).toContain(ReintersectApiUploadFailedError);
    expect(ReintersectApiServiceError.members).toContain(ReintersectApiUnknownError);
  });

  it("retains leaf HTTP statuses", () => {
    expect(HttpApiSchema.getStatusError(ReintersectApiKeyMissingError)).toBe(401);
    expect(HttpApiSchema.getStatusError(ReintersectApiInvalidDocumentError)).toBe(422);
    expect(HttpApiSchema.getStatusError(ReintersectApiCircleMentionUnavailableError)).toBe(422);
    expect(HttpApiSchema.getStatusError(ReintersectApiUploadFailedError)).toBe(502);
    expect(HttpApiSchema.getStatusError(ReintersectApiUnknownError)).toBe(500);
  });

  it("keeps unknown API errors generic, empty, and within the HTTP status range", () => {
    const error = Schema.decodeUnknownSync(ReintersectApiUnknownError)({
      _tag: "ReintersectApiUnknownError",
      message: "Reintersect returned an unrecognized API error.",
      path: [],
      status: 418,
      cause: "not exposed",
    });

    expect(error).toMatchObject({
      _tag: "ReintersectApiUnknownError",
      message: "Reintersect returned an unrecognized API error.",
      path: [],
      status: 418,
    });
    expect(error).not.toHaveProperty("cause");

    for (const status of [99, 418.5, 600]) {
      expect(() =>
        Schema.decodeUnknownSync(ReintersectApiUnknownError)({
          _tag: "ReintersectApiUnknownError",
          message: "Reintersect returned an unrecognized API error.",
          path: [],
          status,
        }),
      ).toThrow();
    }
    expect(() =>
      Schema.decodeUnknownSync(ReintersectApiUnknownError)({
        _tag: "ReintersectApiUnknownError",
        message: "private detail",
        path: ["private"],
        status: 500,
      }),
    ).toThrow();
  });
});
