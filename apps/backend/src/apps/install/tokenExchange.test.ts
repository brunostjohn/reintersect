import { Headers } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Cause, Duration, Effect, Exit, Layer, Option, Redacted, TestClock } from "effect";
import { vi } from "vitest";
import { ADMIN, actingAs } from "#apps/registry/testFixtures";
import { pkceChallengeOf, pkceMatches } from "./authorizationCode";
import { AppInstallsRPCLive } from "./handlers";
import { AppInstallsRPC } from "./rpc";
import {
  CLIENT_SECRET,
  CODE_CHALLENGE,
  CODE_VERIFIER,
  codeFrom,
  InstallTestLayer,
  installLink,
  REDIRECT_URI,
  seedInstallableApp,
} from "./testFixtures";
import { exchangeAuthorizationCode } from "./tokenExchange";

vi.mock("#apps/registry/flag", () => ({ integrationsEnabled: () => Effect.succeed(true) }));

const approveInstall = AppInstallsRPC.accessHandler("ApproveAppInstall").pipe(
  Effect.provide(AppInstallsRPCLive.pipe(Layer.provideMerge(actingAs(ADMIN)))),
);

const installAndAuthorize = (slug = "acme-deploys") =>
  Effect.gen(function* () {
    const { app } = yield* seedInstallableApp({ slug });
    const approve = yield* approveInstall;
    const approved = yield* approve({ ...installLink(app.clientId), config: {} }, Headers.empty);

    return { app, installId: approved.installId, code: codeFrom(approved.redirectUrl) };
  });

const tokenRequest = (clientId: string, code: string) => ({
  grant_type: "authorization_code" as const,
  code,
  redirect_uri: REDIRECT_URI,
  code_verifier: CODE_VERIFIER,
  client_id: clientId,
  client_secret: Redacted.value(CLIENT_SECRET),
});

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

describe("PKCE", () => {
  it("derives the RFC 7636 S256 challenge and compares it in constant time", () => {
    expect(pkceChallengeOf(CODE_VERIFIER)).toBe(CODE_CHALLENGE);
    expect(pkceMatches({ verifier: CODE_VERIFIER, challenge: CODE_CHALLENGE })).toBe(true);
    expect(pkceMatches({ verifier: `${CODE_VERIFIER}x`, challenge: CODE_CHALLENGE })).toBe(false);
    expect(pkceMatches({ verifier: CODE_VERIFIER, challenge: "short" })).toBe(false);
  });
});

describe("exchangeAuthorizationCode", () => {
  it.effect("exchanges a code exactly once for the install, workspace and scope", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, installId, code } = yield* installAndAuthorize();
      const exchanged = yield* exchangeAuthorizationCode(tokenRequest(app.clientId, code));
      const replayed = yield* Effect.exit(
        exchangeAuthorizationCode(tokenRequest(app.clientId, code)),
      );
      const stored = yield* db.appAuthorizationCode.findFirstOrThrow({ where: { installId } });

      expect(exchanged).toStrictEqual({
        install_id: installId,
        workspace_id: REINTERSECT_ORG_ID,
        scope: "replies:write",
      });
      expect(failureOf(replayed)).toMatchObject({
        _tag: "ReintersectAppOAuthInvalidGrantError",
        error: "invalid_grant",
      });
      expect(stored.consumedAt).not.toBeNull();
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("burns the code when the verifier does not match the S256 challenge", () =>
    Effect.gen(function* () {
      const { app, code } = yield* installAndAuthorize();

      const wrongVerifier = yield* Effect.exit(
        exchangeAuthorizationCode({
          ...tokenRequest(app.clientId, code),
          code_verifier: "x".repeat(43),
        }),
      );
      const afterwards = yield* Effect.exit(
        exchangeAuthorizationCode(tokenRequest(app.clientId, code)),
      );

      expect(failureOf(wrongVerifier)).toMatchObject({
        _tag: "ReintersectAppOAuthInvalidGrantError",
        error_description: "The code verifier does not match the code challenge.",
      });
      expect(failureOf(afterwards)).toMatchObject({ _tag: "ReintersectAppOAuthInvalidGrantError" });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("requires the exact redirect URI the code was issued for", () =>
    Effect.gen(function* () {
      const { app, code } = yield* installAndAuthorize();

      const mismatch = yield* Effect.exit(
        exchangeAuthorizationCode({
          ...tokenRequest(app.clientId, code),
          redirect_uri: `${REDIRECT_URI}?next=/`,
        }),
      );

      expect(failureOf(mismatch)).toMatchObject({
        _tag: "ReintersectAppOAuthInvalidGrantError",
        error_description: "The redirect URI does not match the authorization request.",
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("authenticates the client before touching the code", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, installId, code } = yield* installAndAuthorize();
      const wrongSecret = yield* Effect.exit(
        exchangeAuthorizationCode({
          ...tokenRequest(app.clientId, code),
          client_secret: "racs_not-the-secret",
        }),
      );
      const unknownClient = yield* Effect.exit(
        exchangeAuthorizationCode(tokenRequest("rac_nobody", code)),
      );
      const stillUsable = yield* exchangeAuthorizationCode(tokenRequest(app.clientId, code));

      yield* db.app.update({ where: { id: app.id }, data: { archivedAt: new Date() } });

      const archived = yield* Effect.exit(
        exchangeAuthorizationCode(tokenRequest(app.clientId, code)),
      );

      expect(failureOf(wrongSecret)).toMatchObject({
        _tag: "ReintersectAppOAuthInvalidClientError",
        error: "invalid_client",
      });
      expect(failureOf(unknownClient)).toMatchObject({
        _tag: "ReintersectAppOAuthInvalidClientError",
      });
      expect(stillUsable.install_id).toBe(installId);
      expect(failureOf(archived)).toMatchObject({ _tag: "ReintersectAppOAuthInvalidClientError" });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("refuses a code issued to another app", () =>
    Effect.gen(function* () {
      const { code } = yield* installAndAuthorize();
      const { app: other } = yield* seedInstallableApp({ slug: "acme-other" });

      const stolen = yield* Effect.exit(
        exchangeAuthorizationCode(tokenRequest(other.clientId, code)),
      );

      expect(failureOf(stolen)).toMatchObject({ _tag: "ReintersectAppOAuthInvalidGrantError" });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("expires codes after ten minutes", () =>
    Effect.gen(function* () {
      const { app, code } = yield* installAndAuthorize();

      yield* TestClock.adjust(Duration.sum(Duration.minutes(10), Duration.millis(1)));

      const expired = yield* Effect.exit(
        exchangeAuthorizationCode(tokenRequest(app.clientId, code)),
      );

      expect(failureOf(expired)).toMatchObject({ _tag: "ReintersectAppOAuthInvalidGrantError" });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("refuses the code once the install was revoked", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, installId, code } = yield* installAndAuthorize();

      yield* db.appInstall.update({ where: { id: installId }, data: { status: "Revoked" } });

      const revoked = yield* Effect.exit(
        exchangeAuthorizationCode(tokenRequest(app.clientId, code)),
      );

      expect(failureOf(revoked)).toMatchObject({
        _tag: "ReintersectAppOAuthInvalidGrantError",
        error_description: "The install for this authorization code is no longer active.",
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});
