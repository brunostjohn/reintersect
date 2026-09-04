import type { AnalyticsProduct } from "@reintersect/effect/product";
import { ApiKeyAccessSchema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Duration, Effect, Option, Schema } from "effect";

interface RecordApiKeyLifecycleOptions {
  action: "created" | "revoked";
  response: unknown;
  body?: unknown;
  userId: string;
  product?: AnalyticsProduct;
}

const ApiKeyShape = Schema.Struct({
  expiresIn: Schema.NullOr(Schema.Number),
  metadata: Schema.Struct({ access: ApiKeyAccessSchema }),
});

export const recordApiKeyLifecycle = Effect.fn("analytics.recordApiKeyLifecycle")(function* ({
  action,
  response,
  body,
  userId,
  product,
}: RecordApiKeyLifecycleOptions) {
  const analytics = yield* AnalyticsService;

  const key = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.NonEmptyString }))(response);
  if (Option.isNone(key)) return;

  const session = analytics.forSubject({ userId, product });
  if (action === "revoked") {
    yield* session.capture("api_key_revoked", { api_key_id: key.value.id });
    return;
  }

  const shape = Schema.decodeUnknownOption(ApiKeyShape)(body);
  yield* session.capture("api_key_created", {
    api_key_id: key.value.id,
    ...Option.match(shape, {
      onNone: () => ({}),
      onSome: ({ expiresIn, metadata }) => ({
        access: metadata.access,
        expires_in:
          expiresIn === null ? "never" : `${Duration.toDays(Duration.seconds(expiresIn))}d`,
      }),
    }),
  });
});
