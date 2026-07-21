import type { APIRequestContext, APIResponse } from "@playwright/test";
import type { PublicApiKey, PublicApiKeys } from "$e2e/public-api/types";
import { createId } from "@paralleldrive/cuid2";
import { Effect, Schema } from "effect";

const ApiKeyResponseSchema = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
});

const responseBody = Effect.fn("publicApi.e2e.responseBody")(function* (response: APIResponse) {
  yield* Effect.if(response.ok(), {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new Error(`Better Auth request failed with ${response.status()}: ${response.statusText()}`),
      ),
  });

  const body: unknown = yield* Effect.tryPromise(() => response.json());

  return yield* Schema.decodeUnknown(ApiKeyResponseSchema)(body);
});

const createApiKey = Effect.fn("publicApi.e2e.createApiKey")(function* (
  request: APIRequestContext,
  access: PublicApiKey["access"],
) {
  const response = yield* Effect.tryPromise(() =>
    request.post("/auth/api-key/create", {
      data: {
        expiresIn: null,
        metadata: { access },
        name: `Playwright ${access} ${createId().slice(0, 8)}`,
        prefix: "rei_",
      },
    }),
  );
  const key = yield* responseBody(response);

  return { ...key, access } satisfies PublicApiKey;
});

const revokeApiKey = Effect.fn("publicApi.e2e.revokeApiKey")(function* (
  request: APIRequestContext,
  key: PublicApiKey,
) {
  const response = yield* Effect.tryPromise(() =>
    request.post("/auth/api-key/update", { data: { enabled: false, keyId: key.id } }),
  );

  yield* Effect.if(response.ok(), {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        new Error(`API-key revocation failed with ${response.status()}: ${response.statusText()}`),
      ),
  });
});

export const createPublicApiKeys = (request: APIRequestContext) =>
  Effect.all(
    {
      read: createApiKey(request, "read"),
      readWrite: createApiKey(request, "readWrite"),
      revocable: createApiKey(request, "readWrite"),
    },
    { concurrency: 1 },
  ).pipe(
    Effect.map(
      (keys) =>
        ({
          ...keys,
          revoke: (key: PublicApiKey) => Effect.runPromise(revokeApiKey(request, key)),
        }) satisfies PublicApiKeys,
    ),
    Effect.runPromise,
  );

export const revokePublicApiKeys = (request: APIRequestContext, keys: PublicApiKeys) =>
  Effect.forEach([keys.read, keys.readWrite, keys.revocable], (key) => revokeApiKey(request, key), {
    concurrency: 1,
    discard: true,
  }).pipe(Effect.runPromise);
