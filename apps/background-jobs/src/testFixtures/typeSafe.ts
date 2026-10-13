import { TypeSafeUnavailableError } from "@reintersect/effect/errors";
import { TypeSafe } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";

export const TypeSafeUnconfiguredTestLayer = Layer.succeed(
  TypeSafe,
  TypeSafe.make({
    isConfigured: false,
    systemOne: () =>
      Effect.fail(new TypeSafeUnavailableError({ message: "TypeSafe is not configured in tests" })),
  }),
);
