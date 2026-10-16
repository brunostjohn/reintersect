import { describe, expect, it } from "@effect/vitest";
import {
  ReintersectAppBlockNotFoundError,
  ReintersectAppBlocksGetError,
  ReintersectAppScopeMissingError,
} from "@reintersect/api/apps";
import {
  ReintersectApiInternalServerError,
  ReintersectApiServiceUnavailableError,
} from "@reintersect/api/errors";
import {
  AppDevServerOfflineError,
  AppInstallConfigUnreadableError,
  IntegrationBlockNotFoundError,
} from "@reintersect/effect/services";
import { Effect } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { sanitizeAppApiFailures } from "./failures";

const sanitized = <E extends { readonly _tag: string }>(failure: E) =>
  Effect.fail(failure).pipe(sanitizeAppApiFailures(ReintersectAppBlocksGetError), Effect.flip);

describe("sanitizeAppApiFailures", () => {
  it.effect("passes the endpoint's own errors through", () =>
    Effect.gen(function* () {
      const notFound = new ReintersectAppBlockNotFoundError({
        ...reintersectApiErrorFields("Missing.", ["path", "blockId"]),
        blockId: "b1",
      });

      expect(yield* sanitized(notFound)).toBe(notFound);
    }),
  );

  it.effect("answers 503 for app and storage outages, the unreadable install config included", () =>
    Effect.gen(function* () {
      const offline = yield* sanitized(new AppDevServerOfflineError({ installId: "i1" }));
      const unreadable = yield* sanitized(new AppInstallConfigUnreadableError({ installId: "i1" }));

      expect(offline).toBeInstanceOf(ReintersectApiServiceUnavailableError);
      expect(unreadable).toBeInstanceOf(ReintersectApiServiceUnavailableError);
    }),
  );

  it.effect(
    "answers 500 for unmapped domain errors and wire errors the endpoint does not model",
    () =>
      Effect.gen(function* () {
        const domain = yield* sanitized(new IntegrationBlockNotFoundError({ blockId: "b1" }));
        const foreignWire = yield* sanitized(
          new ReintersectAppScopeMissingError({
            ...reintersectApiErrorFields("Missing scope."),
            scope: "blocks:write",
          }),
        );

        expect(domain).toBeInstanceOf(ReintersectApiInternalServerError);
        expect(foreignWire).toBeInstanceOf(ReintersectApiInternalServerError);
      }),
  );
});
