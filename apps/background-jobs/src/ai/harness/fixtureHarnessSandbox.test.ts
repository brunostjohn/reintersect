import { describe, expect, it } from "@effect/vitest";
import { HARNESS_BRIDGE_PORT } from "@reintersect/effect/previewUrls";
import { HarnessCredentialBrokerError } from "@reintersect/effect/services";
import { Effect, Exit, Redacted } from "effect";
import { SANDBOX_WORKSPACE_DIR } from "#services/codingWorkspaceTypes";
import { FIXTURE_HARNESS_CREDENTIAL, fixtureHarnessSandboxSession } from "./fixtureHarnessSandbox";

const ORIGINAL = Redacted.value(FIXTURE_HARNESS_CREDENTIAL);

const credentialRule = (credential: string) => ({
  match: {
    host: "api.anthropic.com",
    headers: [{ key: { exact: "Authorization" }, value: { exact: "Bearer placeholder" } }],
  },
  transform: { headers: { Authorization: `Bearer ${credential}` } },
});

const ACCOUNT_RULE = {
  match: { host: "chatgpt.com", path: { startsWith: "/backend-api/codex" } },
  transform: { headers: { "ChatGPT-Account-ID": "account-1" } },
};

describe("fixtureHarnessSandboxSession", () => {
  it.effect("exposes the workspace, the bridge port and commands that succeed", () =>
    Effect.gen(function* () {
      const { session } = yield* fixtureHarnessSandboxSession();

      const result = yield* Effect.promise(() =>
        Promise.resolve(session.restricted().run({ command: 'mkdir -p "$WORK_DIR"' })),
      );

      expect(session.defaultWorkingDirectory).toBe(SANDBOX_WORKSPACE_DIR);
      expect(session.ports).toEqual([HARNESS_BRIDGE_PORT]);
      expect(result).toEqual({ exitCode: 0, stdout: "", stderr: "" });
    }),
  );

  it.effect("records added transformations, replacing a rule with the same match", () =>
    Effect.gen(function* () {
      const sandbox = yield* fixtureHarnessSandboxSession();
      const add = sandbox.session.addRequestTransformations;

      yield* Effect.promise(() => Promise.resolve(add?.([credentialRule("stale"), ACCOUNT_RULE])));
      yield* Effect.promise(() => Promise.resolve(add?.([credentialRule(ORIGINAL)])));

      expect(yield* sandbox.installedTransformations).toEqual([
        credentialRule(ORIGINAL),
        ACCOUNT_RULE,
      ]);

      yield* Effect.promise(() => Promise.resolve(sandbox.session.setRequestTransformations?.([])));

      expect(yield* sandbox.installedTransformations).toEqual([]);
    }),
  );

  it.effect("withdraws only the transformations that match", () =>
    Effect.gen(function* () {
      const sandbox = yield* fixtureHarnessSandboxSession();
      const add = sandbox.session.addRequestTransformations;

      yield* Effect.promise(() => Promise.resolve(add?.([credentialRule(ORIGINAL), ACCOUNT_RULE])));
      yield* sandbox.withdrawRequestTransformations((rule) => rule.match.host === "chatgpt.com");

      expect(yield* sandbox.installedTransformations).toEqual([credentialRule(ORIGINAL)]);
    }),
  );

  it.effect("reissues the credential into every rule that carries it", () =>
    Effect.gen(function* () {
      const sandbox = yield* fixtureHarnessSandboxSession();

      yield* Effect.promise(() =>
        Promise.resolve(
          sandbox.session.setRequestTransformations?.([credentialRule(ORIGINAL), ACCOUNT_RULE]),
        ),
      );
      yield* sandbox.reissueCredential(Redacted.make("rotated-once"));
      yield* sandbox.reissueCredential(Redacted.make("rotated-twice"));

      expect(yield* sandbox.installedTransformations).toEqual([
        credentialRule("rotated-twice"),
        ACCOUNT_RULE,
      ]);
    }),
  );

  it.effect("fails the reissue when no rule carries the current credential", () =>
    Effect.gen(function* () {
      const sandbox = yield* fixtureHarnessSandboxSession({
        credential: Redacted.make("custom-credential"),
      });

      yield* Effect.promise(() =>
        Promise.resolve(sandbox.session.setRequestTransformations?.([credentialRule(ORIGINAL)])),
      );

      const exit = yield* Effect.exit(sandbox.reissueCredential(Redacted.make("next")));

      expect(exit).toEqual(
        Exit.fail(
          new HarnessCredentialBrokerError({
            message: "No request transformation carries the current model credential",
          }),
        ),
      );
      expect(yield* sandbox.installedTransformations).toEqual([credentialRule(ORIGINAL)]);
    }),
  );
});
