import type { UserModelCredentialsAdapterError } from "#errors/index";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { parseAuthorizationGrant } from "#schema/authorizationGrant";
import { validateAuthorizationGrant } from "#services/userModelCredentials/adapters/utils";

const STORED_STATE = "Yk9wZW5BSVN0YXRlVmFsdWU";
const CODE = "ac_01JQZX9K2M4N6P8R";

const causeTagOf = (exit: Exit.Exit<unknown, UserModelCredentialsAdapterError>) =>
  Exit.isFailure(exit) && exit.cause._tag === "Fail" ? exit.cause.error.cause._tag : undefined;

describe("validateAuthorizationGrant", () => {
  it.effect("yields the code when the grant is intact", () =>
    Effect.gen(function* () {
      const code = yield* validateAuthorizationGrant({
        grant: parseAuthorizationGrant(`${CODE}#${STORED_STATE}`),
        storedState: STORED_STATE,
      });

      expect(code).toBe(CODE);
    }),
  );

  it.effect("reports a denial as a setup failure, not a missing code", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        validateAuthorizationGrant({
          grant: parseAuthorizationGrant(
            `http://localhost:1455/auth/callback?error=access_denied&state=${STORED_STATE}`,
          ),
          storedState: STORED_STATE,
        }),
      );

      expect(causeTagOf(exit)).toBe("UserModelCredentialsAdapterSetupFailedCause");
    }),
  );

  it.effect("prefers the provider error even when the state does not match", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        validateAuthorizationGrant({
          grant: parseAuthorizationGrant(
            "http://localhost:1455/auth/callback?error=access_denied&state=stale",
          ),
          storedState: STORED_STATE,
        }),
      );

      expect(causeTagOf(exit)).toBe("UserModelCredentialsAdapterSetupFailedCause");
    }),
  );

  it.effect("reports a state mismatch", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        validateAuthorizationGrant({
          grant: parseAuthorizationGrant(`${CODE}#someoneElsesState`),
          storedState: STORED_STATE,
        }),
      );

      expect(causeTagOf(exit)).toBe("UserModelCredentialsAdapterStateMismatchCause");
    }),
  );

  it.effect("treats an absent state as a mismatch rather than trusting the code", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        validateAuthorizationGrant({
          grant: parseAuthorizationGrant(CODE),
          storedState: STORED_STATE,
        }),
      );

      expect(causeTagOf(exit)).toBe("UserModelCredentialsAdapterStateMismatchCause");
    }),
  );

  it.effect("reports a missing code once state checks out", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        validateAuthorizationGrant({
          grant: { code: Option.none(), state: Option.some(STORED_STATE), error: Option.none() },
          storedState: STORED_STATE,
        }),
      );

      expect(causeTagOf(exit)).toBe("UserModelCredentialsAdapterMissingCodeCause");
    }),
  );
});
