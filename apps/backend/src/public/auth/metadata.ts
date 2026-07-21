import { decodeApiKeyMetadata, decodeApiKeyMetadataStorage } from "@reintersect/effect/schema";
import { Effect, Match, Option } from "effect";
import { invalidApiKey } from "./principalErrors";

export const decodeVerifiedApiKeyMetadata = Effect.fn("reintersectApi.auth.decodeMetadata")(
  function* (metadata: unknown) {
    const decoded = Match.value(typeof metadata).pipe(
      Match.when("string", () => decodeApiKeyMetadataStorage(metadata)),
      Match.orElse(() => decodeApiKeyMetadata(metadata)),
    );

    return yield* decoded.pipe(
      Effect.catchTag("ParseError", () => Effect.fail(invalidApiKey())),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(invalidApiKey())),
    );
  },
);
