import { describe, expect, it } from "@effect/vitest";
import { CurrentReintersectAppClient } from "@reintersect/api/apps";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Array, Cause, Effect, Exit, Option, Record, Redacted } from "effect";
import { createInstallAccessToken } from "./accessTokens";
import {
  CLIENT_SECRET,
  CODE_VERIFIER,
  InstallTestLayer,
  REDIRECT_URI,
  seedInstallableApp,
} from "./testFixtures";
import { exchangeAuthorizationCode } from "./tokenExchange";
import { INSTALL_TOKENS_PER_CLIENT, OAUTH_CODE_EXCHANGES_PER_CLIENT } from "./tokenResponses";

const failureTagOf = <A, E extends { readonly _tag: string }>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit)
    ? Option.getOrUndefined(Option.map(Cause.failureOption(exit.cause), ({ _tag }) => _tag))
    : "success";

const countTags = (tags: ReadonlyArray<string | undefined>) =>
  Record.map(
    Array.groupBy(tags, (tag) => `${tag}`),
    (group) => group.length,
  );

describe("token endpoint budgets", () => {
  it.effect("stops one client from exchanging codes past its per-minute budget", () =>
    Effect.gen(function* () {
      const { app } = yield* seedInstallableApp();

      const exits = yield* Effect.forEach(Array.range(0, OAUTH_CODE_EXCHANGES_PER_CLIENT), () =>
        Effect.exit(
          exchangeAuthorizationCode({
            grant_type: "authorization_code",
            code: "not-a-real-code",
            redirect_uri: REDIRECT_URI,
            code_verifier: CODE_VERIFIER,
            client_id: app.clientId,
            client_secret: Redacted.value(CLIENT_SECRET),
          }),
        ),
      );

      expect(countTags(exits.map(failureTagOf))).toStrictEqual({
        ReintersectAppOAuthInvalidGrantError: OAUTH_CODE_EXCHANGES_PER_CLIENT,
        ReintersectApiRateLimitExceededError: 1,
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("stops one client from minting install tokens past its per-minute budget", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, version } = yield* seedInstallableApp();
      const install = yield* db.appInstall.create({
        data: {
          appId: app.id,
          organizationId: REINTERSECT_ORG_ID,
          kind: "Workspace",
          versionId: version.id,
          installedByMemberId: BRUNO_MEMBER_ID,
          scopes: ["replies:write"],
        },
        select: { id: true },
      });

      const exits = yield* Effect.forEach(Array.range(0, INSTALL_TOKENS_PER_CLIENT), () =>
        Effect.exit(
          createInstallAccessToken(install.id).pipe(
            Effect.provideService(CurrentReintersectAppClient, {
              appId: app.id,
              clientId: app.clientId,
            }),
          ),
        ),
      );

      expect(countTags(exits.map(failureTagOf))).toStrictEqual({
        success: INSTALL_TOKENS_PER_CLIENT,
        ReintersectApiRateLimitExceededError: 1,
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});
