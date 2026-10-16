import { describe, expect, it } from "@effect/vitest";
import { CurrentReintersectAppClient } from "@reintersect/api/apps";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { AppTokenIssuer } from "@reintersect/effect/services";
import { Cause, Duration, Effect, Exit, Option, Redacted, TestClock } from "effect";
import { createInstallAccessToken } from "#apps/install/accessTokens";
import { InstallTestLayer, seedInstallableApp } from "#apps/install/testFixtures";
import { authenticateAppBlockToken, authenticateAppInstallToken } from "./appPrincipal";

const GRANTED = ["replies:write", "blocks:write"] as const;

const seedInstall = (slug = "acme-deploys") =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { app, version } = yield* seedInstallableApp({ slug, manifest: { scopes: GRANTED } });
    const install = yield* db.appInstall.create({
      data: {
        appId: app.id,
        organizationId: REINTERSECT_ORG_ID,
        kind: "Workspace",
        versionId: version.id,
        installedByMemberId: BRUNO_MEMBER_ID,
        scopes: [...GRANTED],
      },
      select: { id: true },
    });

    return { app, installId: install.id };
  });

const subjectOf = (appId: string, installId: string) => ({
  installId,
  appId,
  workspaceId: REINTERSECT_ORG_ID,
  scopes: GRANTED,
});

const tokenServices = Effect.all({ db: PrismaService, issuer: AppTokenIssuer });

const asInstall = (token: string) =>
  Effect.flatMap(tokenServices, ({ db, issuer }) =>
    authenticateAppInstallToken({ db, issuer, token: Redacted.make(token) }),
  );

const asBlock = (token: string) =>
  Effect.flatMap(tokenServices, ({ db, issuer }) =>
    authenticateAppBlockToken({ db, issuer, token: Redacted.make(token) }),
  );

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

const swapPrefix = (token: string, prefix: string) => token.replace(/^rei[a-z]+_/, prefix);

describe("install access tokens", () => {
  it.effect("mint a one hour reiapp_ token only for the app's own live install", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { app, installId } = yield* seedInstall();
      const { app: other } = yield* seedInstallableApp({ slug: "acme-other" });
      const mint = (appId: string) =>
        createInstallAccessToken(installId).pipe(
          Effect.provideService(CurrentReintersectAppClient, { appId, clientId: "rac_test" }),
        );

      const minted = yield* mint(app.id);
      const foreign = yield* Effect.exit(mint(other.id));

      yield* db.appInstall.update({
        where: { id: installId },
        data: { status: "AwaitingReconsent" },
      });

      const awaiting = yield* mint(app.id);

      yield* db.appInstall.update({ where: { id: installId }, data: { status: "Revoked" } });

      const revoked = yield* Effect.exit(mint(app.id));

      expect(minted.token).toMatch(/^reiapp_[\w-]+\.[\w-]+\.[\w-]+$/);
      expect(minted.expires_at.getTime()).toBe(Duration.toMillis(Duration.hours(1)));
      expect(awaiting.token).toMatch(/^reiapp_/);
      expect(failureOf(foreign)).toMatchObject({
        _tag: "ReintersectAppInstallNotFoundError",
        installId,
      });
      expect(failureOf(revoked)).toMatchObject({
        _tag: "ReintersectAppInstallRevokedError",
        installId,
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});

describe("app principal middleware", () => {
  it.effect("narrows token scopes to the scopes the install still holds", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const issuer = yield* AppTokenIssuer;

      const { app, installId } = yield* seedInstall();
      const { token } = yield* issuer.issueInstallToken(subjectOf(app.id, installId));

      yield* db.appInstall.update({
        where: { id: installId },
        data: { scopes: ["replies:write", "notifications:write"] },
      });

      const principal = yield* asInstall(token);

      expect(principal).toStrictEqual({
        kind: "install",
        installId,
        appId: app.id,
        workspaceId: REINTERSECT_ORG_ID,
        scopes: ["replies:write"],
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("rejects an unexpired token as soon as the install or app goes away", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const issuer = yield* AppTokenIssuer;

      const { app, installId } = yield* seedInstall();
      const { token } = yield* issuer.issueInstallToken(subjectOf(app.id, installId));
      const setStatus = (status: "Active" | "Revoked" | "Suspended") =>
        db.appInstall.update({ where: { id: installId }, data: { status } });

      const accepted = yield* asInstall(token);

      yield* setStatus("Revoked");

      const revoked = yield* Effect.exit(asInstall(token));

      yield* setStatus("Suspended");

      const suspended = yield* Effect.exit(asInstall(token));

      yield* setStatus("Active");
      yield* db.app.update({ where: { id: app.id }, data: { archivedAt: new Date() } });

      const archived = yield* Effect.exit(asInstall(token));

      expect(accepted.installId).toBe(installId);
      expect(failureOf(revoked)).toMatchObject({ _tag: "ReintersectAppInstallRevokedError" });
      expect(failureOf(suspended)).toMatchObject({ _tag: "ReintersectAppInstallRevokedError" });
      expect(failureOf(archived)).toMatchObject({ _tag: "ReintersectAppInstallRevokedError" });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("refuses tokens of another kind, another workspace or no token at all", () =>
    Effect.gen(function* () {
      const issuer = yield* AppTokenIssuer;

      const { app, installId } = yield* seedInstall();
      const subject = subjectOf(app.id, installId);
      const interaction = yield* issuer.issueInteractionToken({
        ...subject,
        blockId: "block_1",
        invocationId: "invocation_1",
      });
      const call = yield* issuer.issueCallToken({
        ...subject,
        audience: "https://acme.example.com/mcp",
        memberId: BRUNO_MEMBER_ID,
      });
      const install = yield* issuer.issueInstallToken(subject);
      const foreign = yield* issuer.issueInstallToken({ ...subject, workspaceId: SANDBOX_ORG_ID });

      const rejected = yield* Effect.forEach(
        [
          asInstall(interaction.token),
          asInstall(swapPrefix(interaction.token, "reiapp_")),
          asInstall(call.token),
          asInstall(`reiapp_${call.token}`),
          asInstall(foreign.token),
          asInstall("reiapp_not.a.jwt"),
          asBlock(swapPrefix(install.token, "reiint_")),
        ],
        (attempt) => Effect.map(Effect.exit(attempt), failureOf),
      );
      const missing = yield* Effect.exit(asInstall(""));

      expect(rejected).toHaveLength(7);
      expect(rejected.every((error) => error?._tag === "ReintersectAppTokenInvalidError")).toBe(
        true,
      );
      expect(failureOf(missing)).toMatchObject({ _tag: "ReintersectAppTokenMissingError" });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("tells expired install tokens apart from expired interaction tokens", () =>
    Effect.gen(function* () {
      const issuer = yield* AppTokenIssuer;

      const { app, installId } = yield* seedInstall();
      const subject = subjectOf(app.id, installId);
      const install = yield* issuer.issueInstallToken(subject);
      const interaction = yield* issuer.issueInteractionToken({
        ...subject,
        blockId: "block_1",
        invocationId: "invocation_1",
      });

      yield* TestClock.adjust(Duration.hours(2));

      const expiredInstall = yield* Effect.exit(asInstall(install.token));
      const expiredInteraction = yield* Effect.exit(asBlock(interaction.token));

      expect(failureOf(expiredInstall)).toMatchObject({
        _tag: "ReintersectAppTokenInvalidError",
        message: "The install token expired.",
      });
      expect(failureOf(expiredInteraction)).toMatchObject({
        _tag: "ReintersectAppInteractionExpiredError",
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );

  it.effect("lets block endpoints accept install tokens and block-scoped interaction tokens", () =>
    Effect.gen(function* () {
      const issuer = yield* AppTokenIssuer;

      const { app, installId } = yield* seedInstall();
      const subject = subjectOf(app.id, installId);
      const install = yield* issuer.issueInstallToken(subject);
      const interaction = yield* issuer.issueInteractionToken({
        ...subject,
        blockId: "block_1",
        invocationId: "invocation_1",
      });

      const viaInstall = yield* asBlock(install.token);
      const viaInteraction = yield* asBlock(interaction.token);

      expect(viaInstall).toMatchObject({ kind: "install", installId, scopes: GRANTED });
      expect(viaInteraction).toStrictEqual({
        kind: "interaction",
        installId,
        appId: app.id,
        workspaceId: REINTERSECT_ORG_ID,
        scopes: GRANTED,
        blockId: "block_1",
      });
    }).pipe(Effect.provide(InstallTestLayer)),
  );
});
