import { HttpApiSchema } from "@effect/platform";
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
  });

  it("retains leaf HTTP statuses", () => {
    expect(HttpApiSchema.getStatusError(ReintersectApiKeyMissingError)).toBe(401);
    expect(HttpApiSchema.getStatusError(ReintersectApiInvalidDocumentError)).toBe(422);
    expect(HttpApiSchema.getStatusError(ReintersectApiCircleMentionUnavailableError)).toBe(422);
    expect(HttpApiSchema.getStatusError(ReintersectApiUploadFailedError)).toBe(502);
  });
});
