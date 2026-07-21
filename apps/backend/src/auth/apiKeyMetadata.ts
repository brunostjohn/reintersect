import { decodeApiKeyMetadata } from "@reintersect/effect/schema";
import { APIError } from "better-auth";
import { Effect } from "effect";

export const DEFAULT_API_KEY_ACCESS = "read" as const;

/**
 * Normalizes metadata at Better Auth's object boundary. The API-key plugin is
 * responsible for serializing this object for storage, so this must never
 * return a JSON string.
 */
const decodeApiKeyMetadataForAuth = Effect.fn("auth.apiKey.decodeMetadata")(function* (
  metadata: unknown,
) {
  return yield* decodeApiKeyMetadata(metadata).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(
        new APIError("BAD_REQUEST", {
          message: "Invalid API key metadata",
        }),
      ),
    ),
  );
});

const submittedAccess = (metadata: unknown) =>
  typeof metadata === "object" && metadata !== null && "access" in metadata
    ? metadata.access
    : DEFAULT_API_KEY_ACCESS;

export const normalizeApiKeyCreateMetadata = Effect.fn("auth.apiKey.normalizeCreateMetadata")(
  function* (metadata: unknown, memberId: string) {
    return yield* decodeApiKeyMetadataForAuth({
      access: submittedAccess(metadata),
      memberId,
    });
  },
);
