import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Exit, Option } from "effect";
import {
  UserModelCredentialsProviderError,
  UserModelCredentialsProviderStateNotFoundCause,
} from "#errors/index";
import {
  clearSessions,
  putDeviceSession,
  putOauthSession,
  readDeviceSession,
  readOauthSession,
} from "#services/userModelCredentials/setupSession";
import { RedisTestLayer } from "#testFixtures/redis";
import { CredentialOwner } from "#types/modelAuth";

const USER_ID = "usr_admin";

const PERSONAL = {
  provider: "AnthropicClaudeCode",
  userId: USER_ID,
  owner: CredentialOwner.User({ userId: USER_ID }),
} as const;

const WORKSPACE = {
  ...PERSONAL,
  owner: CredentialOwner.Workspace({ organizationId: USER_ID }),
} as const;

const TTL = Duration.minutes(10);

const MISSING = Exit.fail(
  new UserModelCredentialsProviderError({
    cause: new UserModelCredentialsProviderStateNotFoundCause({ originalError: Option.none() }),
  }),
);

describe("setup sessions", () => {
  it.effect("keeps a workspace paste flow apart from the same person's own flow", () =>
    Effect.gen(function* () {
      yield* putOauthSession({ ...PERSONAL, state: "personal", verifier: "personal-v", ttl: TTL });
      yield* putOauthSession({
        ...WORKSPACE,
        state: "workspace",
        verifier: "workspace-v",
        ttl: TTL,
      });

      expect(yield* readOauthSession(PERSONAL)).toStrictEqual({
        state: "personal",
        verifier: "personal-v",
      });
      expect(yield* readOauthSession(WORKSPACE)).toStrictEqual({
        state: "workspace",
        verifier: "workspace-v",
      });
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("never reads a personal device flow as a workspace one", () =>
    Effect.gen(function* () {
      yield* putDeviceSession({
        ...PERSONAL,
        provider: "OpenAICodex",
        deviceAuthId: "device-auth",
        userCode: "ABCD-EFGH",
        verificationUrl: "https://example.test/device",
        intervalSeconds: 5,
        ttl: TTL,
      });

      const personal = yield* Effect.exit(
        readDeviceSession({ ...PERSONAL, provider: "OpenAICodex" }),
      );
      const workspace = yield* Effect.exit(
        readDeviceSession({ ...WORKSPACE, provider: "OpenAICodex" }),
      );

      expect(Exit.isSuccess(personal)).toBe(true);
      expect(workspace).toStrictEqual(MISSING);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("clears only the flow of the owner it was asked to clear", () =>
    Effect.gen(function* () {
      yield* putOauthSession({ ...PERSONAL, state: "personal", verifier: "personal-v", ttl: TTL });
      yield* putOauthSession({
        ...WORKSPACE,
        state: "workspace",
        verifier: "workspace-v",
        ttl: TTL,
      });
      yield* clearSessions(WORKSPACE);

      const workspace = yield* Effect.exit(readOauthSession(WORKSPACE));

      expect(workspace).toStrictEqual(MISSING);
      expect(yield* readOauthSession(PERSONAL)).toStrictEqual({
        state: "personal",
        verifier: "personal-v",
      });
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
