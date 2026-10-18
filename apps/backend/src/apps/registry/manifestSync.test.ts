import type { ReintersectJsonValue } from "@reintersect/api";
import type { ReintersectAppDeveloperPrincipal } from "@reintersect/api/apps";
import { describe, expect, it } from "@effect/vitest";
import { CurrentReintersectAppDeveloper } from "@reintersect/api/apps";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { appRuntimeSettings } from "@reintersect/effect/services";
import { Cause, Effect, Exit, Option } from "effect";
import { syncAppManifest } from "./manifestSync";
import {
  ADMIN,
  MEMBER,
  OWNER,
  RegistryTestLayer,
  seedRegistryApp,
  testManifest,
} from "./testFixtures";

const asMember = (member: typeof OWNER): ReintersectAppDeveloperPrincipal => ({
  kind: "member",
  memberId: member.memberId,
  userId: member.userId,
  workspaceId: REINTERSECT_ORG_ID,
});

const asDeploy = (appId: string, previewOnly = false): ReintersectAppDeveloperPrincipal => ({
  kind: "deploy",
  appId,
  workspaceId: REINTERSECT_ORG_ID,
  repository: "acme/deploys",
  ref: previewOnly ? "refs/pull/7/merge" : "refs/heads/main",
  sha: "0123456789abcdef0123456789abcdef01234567",
  previewOnly,
});

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

describe("syncAppManifest", () => {
  it.effect("publishes for the owner and a workspace admin but hides the app from members", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const manifest = testManifest();

      const owned = yield* syncAppManifest({ appId: app.id, manifest, target: "production" }).pipe(
        Effect.provideService(CurrentReintersectAppDeveloper, asMember(OWNER)),
      );
      const administered = yield* syncAppManifest({
        appId: app.id,
        manifest: testManifest({ scopes: [] }),
        target: "production",
      }).pipe(Effect.provideService(CurrentReintersectAppDeveloper, asMember(ADMIN)));
      const hidden = yield* Effect.exit(
        syncAppManifest({ appId: app.id, manifest, target: "production" }).pipe(
          Effect.provideService(CurrentReintersectAppDeveloper, asMember(MEMBER)),
        ),
      );

      expect(owned).toMatchObject({
        appId: app.id,
        number: 1,
        status: "published",
        target: "production",
        reconsentRequired: false,
        playgroundUrl: null,
      });
      expect(administered).toMatchObject({ number: 2, status: "published" });
      expect(failureOf(hidden)).toMatchObject({ _tag: "ReintersectAppNotFoundError" });
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("refuses manifests that do not describe this app", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const hosted = yield* seedRegistryApp({ slug: "acme-hosted", hosting: "Hosted" });
      const sync = (options: Parameters<typeof syncAppManifest>[0]) =>
        Effect.exit(
          syncAppManifest(options).pipe(
            Effect.provideService(CurrentReintersectAppDeveloper, asMember(OWNER)),
          ),
        );

      const wrongSlug = yield* sync({
        appId: app.id,
        manifest: testManifest({ slug: "someone-else" }),
        target: "production",
      });
      const publicSuffix = yield* sync({
        appId: app.id,
        manifest: testManifest({ domains: ["vercel.app"] }),
        target: "production",
      });
      const hostedProduction = yield* sync({
        appId: hosted.id,
        manifest: testManifest({
          slug: "acme-hosted",
          hosting: "reintersect",
          endpoint: undefined,
        }),
        target: "production",
      });
      const hostedPreview = yield* sync({
        appId: hosted.id,
        manifest: testManifest({
          slug: "acme-hosted",
          hosting: "reintersect",
          endpoint: undefined,
        }),
        target: "preview",
      });

      expect(failureOf(wrongSlug)).toMatchObject({ reason: "slug-mismatch" });
      expect(failureOf(publicSuffix)).toMatchObject({ reason: "public-suffix-host" });
      expect(failureOf(hostedProduction)).toMatchObject({ reason: "hosting-mismatch" });
      expect(Exit.isSuccess(hostedPreview)).toBe(true);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("refuses Reintersect hosts as outbound hosts and schemas that expand too far", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const sync = (manifest: ReturnType<typeof testManifest>) =>
        Effect.exit(
          syncAppManifest({ appId: app.id, manifest, target: "production" }).pipe(
            Effect.provideService(CurrentReintersectAppDeveloper, asMember(OWNER)),
          ),
        );
      const levels = Object.fromEntries(
        Array.from({ length: 6 }, (_, level): [string, ReintersectJsonValue] => [
          `L${level}`,
          level === 5
            ? { type: "string" }
            : { anyOf: Array.from({ length: 10 }, () => ({ $ref: `#/$defs/L${level + 1}` })) },
        ]),
      );
      const block = {
        type: "status",
        title: "Status",
        insertable: true,
        reopenable: false,
        props: { type: "object", properties: { label: { $ref: "#/$defs/L0" } }, $defs: levels },
        state: { type: "object" },
        inputs: {},
        sections: [],
        actions: [],
      } as const;

      const refusals = yield* Effect.forEach(
        [
          testManifest({ egressHosts: ["api.vercel.com", "*.reintersect.com"] }),
          testManifest({ egressHosts: ["dev.api-internal.corp.reintersect.com"] }),
          testManifest({ egressHosts: ["acme.reintersect.app"] }),
          testManifest({ egressHosts: ["postgres://db.reintersect.com:5432"] }),
          testManifest({ blocks: [block] }),
        ],
        (manifest) => sync(manifest).pipe(Effect.map(failureOf)),
      );
      const allowed = yield* sync(testManifest({ egressHosts: ["reintersect.example.com"] }));

      expect(refusals).toMatchObject([
        { reason: "reserved-domain", path: ["egressHosts", 1] },
        { reason: "reserved-domain", path: ["egressHosts", 0] },
        { reason: "reserved-domain", path: ["egressHosts", 0] },
        { reason: "reserved-domain", path: ["egressHosts", 0] },
        { reason: "schema-too-complex", path: ["blocks", 0, "props"] },
      ]);
      expect(Exit.isSuccess(allowed)).toBe(true);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("only lets a deploy token publish the app it was minted for", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const other = yield* seedRegistryApp({ slug: "acme-other" });
      const deploy = asDeploy(other.id);

      const refused = yield* Effect.exit(
        syncAppManifest({ appId: app.id, manifest: testManifest(), target: "production" }).pipe(
          Effect.provideService(CurrentReintersectAppDeveloper, deploy),
        ),
      );
      const published = yield* syncAppManifest({
        appId: other.id,
        manifest: testManifest({ slug: "acme-other" }),
        target: "production",
      }).pipe(Effect.provideService(CurrentReintersectAppDeveloper, deploy));

      expect(failureOf(refused)).toMatchObject({ _tag: "ReintersectAppNotFoundError" });
      expect(published).toMatchObject({ number: 1, status: "published" });
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("keeps pull request deploy tokens on previews and records their ref and sha", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const app = yield* seedRegistryApp();
      const pullRequest = asDeploy(app.id, true);
      const sync = (target: "preview" | "production") =>
        syncAppManifest({ appId: app.id, manifest: testManifest(), target }).pipe(
          Effect.provideService(CurrentReintersectAppDeveloper, pullRequest),
        );

      const refused = yield* Effect.exit(sync("production"));
      const preview = yield* sync("preview");
      const recorded = yield* db.appVersion.findUniqueOrThrow({
        where: { id: preview.id },
        select: { createdVia: true, githubRepository: true, githubRef: true, githubSha: true },
      });

      expect(failureOf(refused)).toMatchObject({
        _tag: "ReintersectAppDeployTargetForbiddenError",
        message: "This deploy token can only change previews.",
      });
      expect(preview).toMatchObject({ status: "preview", target: "preview" });
      expect(recorded).toEqual({
        createdVia: "GithubOidc",
        githubRepository: "acme/deploys",
        githubRef: "refs/pull/7/merge",
        githubSha: "0123456789abcdef0123456789abcdef01234567",
      });
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("refuses reserved names and wildcards over country public suffixes", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const sync = (manifest: ReturnType<typeof testManifest>) =>
        Effect.exit(
          syncAppManifest({ appId: app.id, manifest, target: "production" }).pipe(
            Effect.provideService(CurrentReintersectAppDeveloper, asMember(OWNER)),
          ),
        ).pipe(Effect.map(failureOf));

      const refusals = yield* Effect.forEach(
        [
          testManifest({ name: "Reintersect Support" }),
          testManifest({ name: "Admin" }),
          testManifest({ egressHosts: ["*.co.nz"] }),
          testManifest({ egressHosts: ["*.com.cn"] }),
          testManifest({ domains: ["co.nz"] }),
        ],
        sync,
      );

      expect(refusals).toMatchObject([
        { reason: "reserved-name", path: ["name"] },
        { reason: "reserved-name", path: ["name"] },
        { reason: "public-suffix-host", path: ["egressHosts", 0] },
        { reason: "public-suffix-host", path: ["egressHosts", 0] },
        { reason: "public-suffix-host", path: ["domains", 0] },
      ]);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("serves MCP only from a verified domain or the hosted app's own host", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { root } = yield* appRuntimeSettings;
      const linked = yield* seedRegistryApp();
      const hosted = yield* seedRegistryApp({ slug: "acme-hosted", hosting: "Hosted" });
      const privateApp = yield* seedRegistryApp({ slug: "acme-private" });

      yield* db.app.updateMany({
        where: { id: { in: [linked.id, hosted.id] } },
        data: { distribution: "Link" },
      });

      const sync = (appId: string, manifest: ReturnType<typeof testManifest>) =>
        Effect.exit(
          syncAppManifest({ appId, manifest, target: "preview" }).pipe(
            Effect.provideService(CurrentReintersectAppDeveloper, asMember(OWNER)),
          ),
        );
      const selfHosted = (slug: string, url: string) =>
        testManifest({ slug, mcp: { url, auth: "reintersect" } });
      const hostedManifest = (url: string) =>
        testManifest({
          slug: "acme-hosted",
          hosting: "reintersect",
          endpoint: undefined,
          mcp: { url, auth: "reintersect" },
        });

      const unclaimed = yield* sync(
        linked.id,
        selfHosted("acme-deploys", "https://mcp.other-vendor.com/mcp"),
      );
      const unverified = yield* sync(
        linked.id,
        selfHosted("acme-deploys", "https://acme.example.com/mcp"),
      );

      yield* db.appDomain.create({
        data: {
          appId: linked.id,
          domain: "example.com",
          method: "DnsTxt",
          token: "t",
          verifiedAt: new Date(),
        },
      });

      const verified = yield* sync(
        linked.id,
        selfHosted("acme-deploys", "https://acme.example.com/mcp"),
      );
      const otherHostedApp = yield* sync(
        hosted.id,
        hostedManifest(`https://acme-other.${root}/mcp`),
      );
      const ownHost = yield* sync(hosted.id, hostedManifest(`https://acme-hosted.${root}/mcp`));
      const privateElsewhere = yield* sync(
        privateApp.id,
        selfHosted("acme-private", "https://mcp.other-vendor.com/mcp"),
      );

      expect(failureOf(unclaimed)).toMatchObject({
        reason: "mcp-host-unverified",
        path: ["mcp", "url"],
      });
      expect(failureOf(unverified)).toMatchObject({ reason: "mcp-host-unverified" });
      expect(Exit.isSuccess(verified)).toBe(true);
      expect(failureOf(otherHostedApp)).toMatchObject({ reason: "mcp-host-unverified" });
      expect(Exit.isSuccess(ownHost)).toBe(true);
      expect(Exit.isSuccess(privateElsewhere)).toBe(true);
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("releases the owner's dev app under its dev slug and keeps other apps strict", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const { root } = yield* appRuntimeSettings;
      const devApp = yield* seedRegistryApp({ slug: "acme-deploys-a1b2c3" });
      const hostedDevApp = yield* seedRegistryApp({ slug: "launchpad-0f0f0f", hosting: "Hosted" });
      const productionApp = yield* seedRegistryApp({ slug: "acme-prod" });

      const sync = (
        developer: ReintersectAppDeveloperPrincipal,
        options: Parameters<typeof syncAppManifest>[0],
      ) =>
        Effect.exit(
          syncAppManifest(options).pipe(
            Effect.provideService(CurrentReintersectAppDeveloper, developer),
          ),
        );
      const latestManifest = (appId: string) =>
        db.appVersion
          .findFirst({ where: { appId }, orderBy: { number: "desc" }, select: { manifest: true } })
          .pipe(Effect.map((version) => version?.manifest));

      const selfHosted = yield* sync(asMember(OWNER), {
        appId: devApp.id,
        manifest: testManifest(),
        target: "preview",
      });
      const hosted = yield* sync(asMember(OWNER), {
        appId: hostedDevApp.id,
        manifest: testManifest({
          slug: "launchpad",
          hosting: "reintersect",
          endpoint: undefined,
          mcp: { url: `https://launchpad.${root}/mcp`, auth: "reintersect" },
        }),
        target: "preview",
      });
      const administered = yield* sync(asMember(ADMIN), {
        appId: devApp.id,
        manifest: testManifest(),
        target: "preview",
      });
      const deployed = yield* sync(asDeploy(devApp.id), {
        appId: devApp.id,
        manifest: testManifest(),
        target: "preview",
      });
      const production = yield* sync(asMember(OWNER), {
        appId: productionApp.id,
        manifest: testManifest({ slug: "acme" }),
        target: "production",
      });

      expect(Exit.isSuccess(selfHosted)).toBe(true);
      expect(Exit.isSuccess(hosted)).toBe(true);
      expect(yield* latestManifest(devApp.id)).toMatchObject({ slug: "acme-deploys-a1b2c3" });
      expect(yield* latestManifest(hostedDevApp.id)).toMatchObject({
        slug: "launchpad-0f0f0f",
        mcp: { url: `https://launchpad-0f0f0f.${root}/mcp` },
      });
      expect(failureOf(administered)).toMatchObject({ reason: "slug-mismatch" });
      expect(failureOf(deployed)).toMatchObject({ reason: "slug-mismatch" });
      expect(failureOf(production)).toMatchObject({ reason: "slug-mismatch" });
    }).pipe(Effect.provide(RegistryTestLayer)),
  );
});

describe("syncAppManifest with an icon set in code", () => {
  const codeIcon = (appId: string, digit: string) =>
    `appIcons/${appId}/code/${digit.repeat(64)}.png`;

  const appIcon = (appId: string) =>
    Effect.flatMap(PrismaService, (db) =>
      db.app.findUniqueOrThrow({
        where: { id: appId },
        select: { iconAssetId: true, iconSetInCode: true },
      }),
    );

  it.effect("moves the app's icon with production versions only", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const sync = (icon: string | undefined, target: "preview" | "production") =>
        syncAppManifest({ appId: app.id, manifest: testManifest({ icon }), target }).pipe(
          Effect.provideService(CurrentReintersectAppDeveloper, asMember(OWNER)),
        );

      yield* sync(codeIcon(app.id, "a"), "preview");

      const afterPreview = yield* appIcon(app.id);

      yield* sync(codeIcon(app.id, "a"), "production");

      const afterProduction = yield* appIcon(app.id);

      yield* sync(codeIcon(app.id, "b"), "preview");

      const afterSecondPreview = yield* appIcon(app.id);

      yield* sync(undefined, "production");

      const afterRemoval = yield* appIcon(app.id);

      expect(afterPreview).toEqual({ iconAssetId: null, iconSetInCode: false });
      expect(afterProduction).toEqual({ iconAssetId: codeIcon(app.id, "a"), iconSetInCode: true });
      expect(afterSecondPreview).toEqual(afterProduction);
      expect(afterRemoval).toEqual({ iconAssetId: codeIcon(app.id, "a"), iconSetInCode: false });
    }).pipe(Effect.provide(RegistryTestLayer)),
  );

  it.effect("refuses icons that were not uploaded for this app", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const other = yield* seedRegistryApp({ slug: "acme-other" });
      const sync = (icon: string) =>
        Effect.exit(
          syncAppManifest({
            appId: app.id,
            manifest: testManifest({ icon }),
            target: "production",
          }).pipe(Effect.provideService(CurrentReintersectAppDeveloper, asMember(OWNER))),
        );

      const foreign = yield* sync(codeIcon(other.id, "a"));
      const uploadedInSettings = yield* sync(`appIcons/${app.id}/settings-icon.png`);
      const unchanged = yield* appIcon(app.id);

      expect(failureOf(foreign)).toMatchObject({ reason: "icon-unknown", path: ["icon"] });
      expect(failureOf(uploadedInSettings)).toMatchObject({ reason: "icon-unknown" });
      expect(unchanged).toEqual({ iconAssetId: null, iconSetInCode: false });
    }).pipe(Effect.provide(RegistryTestLayer)),
  );
});
