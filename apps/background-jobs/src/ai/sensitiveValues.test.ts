import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  CodingEnvironmentVariables,
  CodingEnvironmentVariableUnavailableError,
} from "#services/codingEnvironmentVariables";
import { resolveSensitiveValues } from "./sensitiveValues";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const environmentLayer = (effective: ReturnType<typeof vi.fn>) =>
  Layer.succeed(CodingEnvironmentVariables, { effective } as unknown as CodingEnvironmentVariables);

const resolvingEffective = () =>
  vi.fn(() => Effect.succeed({ sensitiveValues: ["workspace-token", "personal-token"] }));

const unavailableEffective = () =>
  vi.fn(() =>
    Effect.fail(
      new CodingEnvironmentVariableUnavailableError({
        message: "The workspace's environment variables couldn't be read.",
      }),
    ),
  );

describe("resolveSensitiveValues", () => {
  it.effect("returns the effective sensitive values", () =>
    resolveSensitiveValues({ personalAvailable: true, user: USER }).pipe(
      Effect.tap((sensitiveValues) =>
        Effect.sync(() => {
          expect(sensitiveValues).toEqual(["workspace-token", "personal-token"]);
        }),
      ),
      Effect.provide(environmentLayer(resolvingEffective())),
    ),
  );

  it.effect("fails closed when the environment variables cannot be read", () =>
    resolveSensitiveValues({ personalAvailable: true, user: USER }).pipe(
      Effect.flip,
      Effect.tap((error) =>
        Effect.sync(() => {
          expect(error._tag).toBe("CodingEnvironmentVariableUnavailableError");
        }),
      ),
      Effect.provide(environmentLayer(unavailableEffective())),
    ),
  );

  it.effect("passes personal availability to the environment service", () => {
    const effective = resolvingEffective();

    return resolveSensitiveValues({ personalAvailable: false, user: USER }).pipe(
      Effect.tap(() =>
        Effect.sync(() => {
          expect(effective).toHaveBeenCalledWith({}, false);
        }),
      ),
      Effect.provide(environmentLayer(effective)),
    );
  });
});
