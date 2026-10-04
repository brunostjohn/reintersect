import { ConfigProvider, Effect, Exit } from "effect";
import { describe, expect, it, vi } from "vitest";

interface DeploymentBuild {
  readonly building: boolean;
  readonly dev: boolean;
  readonly CI: string;
  readonly VERCEL: string;
  readonly APP_DEPLOYMENT_ENV: string;
}

const LOCAL_RUNTIME: DeploymentBuild = {
  building: false,
  dev: true,
  CI: "",
  VERCEL: "",
  APP_DEPLOYMENT_ENV: "",
};

const DEPLOYED_RUNTIME: DeploymentBuild = { ...LOCAL_RUNTIME, dev: false };

const importDeployment = ({ building, dev, ...env }: DeploymentBuild) => {
  vi.resetModules();
  vi.doMock("$app/environment", () => ({ building, browser: false, dev, version: "" }));
  vi.doMock("$env/static/private", () => env);

  return import("./deployment");
};

const resolveOrigins = async (build: DeploymentBuild, runtimeEnv: Record<string, string>) => {
  const { sharedApolloOrigin, sharedBackendUrl, sharedOrigin } = await importDeployment(build);

  return Effect.runSyncExit(
    Effect.all({
      backendUrl: sharedBackendUrl,
      shareOrigin: sharedOrigin,
      imagesOrigin: sharedApolloOrigin,
    }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(runtimeEnv))))),
  );
};

describe("share app deployment build", () => {
  it.each([
    { CI: "true", VERCEL: "" },
    { CI: "", VERCEL: "1" },
  ])("fails a deployment build without APP_DEPLOYMENT_ENV (%o)", async (deployment) => {
    await expect(
      importDeployment({ ...DEPLOYED_RUNTIME, building: true, ...deployment }),
    ).rejects.toThrow(/APP_DEPLOYMENT_ENV/u);
  });

  it("builds for a deployment once APP_DEPLOYMENT_ENV is set", async () => {
    await expect(
      importDeployment({
        ...DEPLOYED_RUNTIME,
        building: true,
        VERCEL: "1",
        APP_DEPLOYMENT_ENV: "production",
      }),
    ).resolves.toHaveProperty("sharedOrigin");
  });

  it("lets a local production build through without it", async () => {
    await expect(importDeployment({ ...DEPLOYED_RUNTIME, building: true })).resolves.toHaveProperty(
      "sharedBackendUrl",
    );
  });
});

describe("share app origins", () => {
  it("reaches the stack backend over loopback and links the stack's share origin", async () => {
    const exit = await resolveOrigins(LOCAL_RUNTIME, {
      STACK_BACKEND_PORT: "20200",
      STACK_SHARED_URL: "https://shared.feature-a1b2c3.reintersect.local:1355",
    });

    expect(exit).toStrictEqual(
      Exit.succeed({
        backendUrl: "http://127.0.0.1:20200",
        shareOrigin: "https://shared.feature-a1b2c3.reintersect.local:1355",
        imagesOrigin: "https://local-dev.apollo.cdn-internal.corp.reintersect.com",
      }),
    );
  });

  it.each([
    {
      stage: "dev",
      backendUrl: "https://dev.api-internal.corp.reintersect.com",
      shareOrigin: "https://dev.shared-internal.corp.reintersect.com",
      imagesOrigin: "https://dev.apollo.cdn-internal.corp.reintersect.com",
    },
    {
      stage: "production",
      backendUrl: "https://api.reintersect.com",
      shareOrigin: "https://shared.reintersect.com",
      imagesOrigin: "https://apollo.cdn.reintersect.com",
    },
  ])(
    "derives the $stage deployment's backend, share and image origin",
    async ({ stage, ...origins }) => {
      const exit = await resolveOrigins(DEPLOYED_RUNTIME, { APP_DEPLOYMENT_ENV: stage });

      expect(exit).toStrictEqual(Exit.succeed(origins));
    },
  );

  it.each([
    { runtime: DEPLOYED_RUNTIME, label: "a deployment" },
    { runtime: LOCAL_RUNTIME, label: "development" },
  ])("takes the image origin from APOLLO_ORIGIN in $label", async ({ runtime }) => {
    const exit = await resolveOrigins(runtime, {
      APP_DEPLOYMENT_ENV: "dev",
      APOLLO_ORIGIN: "https://apollo.cdn.test",
    });

    expect(exit).toStrictEqual(
      Exit.succeed(expect.objectContaining({ imagesOrigin: "https://apollo.cdn.test" })),
    );
  });

  it("ignores an empty APOLLO_ORIGIN and derives the stage's image origin", async () => {
    const exit = await resolveOrigins(DEPLOYED_RUNTIME, {
      APP_DEPLOYMENT_ENV: "production",
      APOLLO_ORIGIN: "",
    });

    expect(exit).toStrictEqual(
      Exit.succeed(expect.objectContaining({ imagesOrigin: "https://apollo.cdn.reintersect.com" })),
    );
  });

  it("falls back to the default local ports in development outside the stack", async () => {
    const exit = await resolveOrigins(LOCAL_RUNTIME, {});

    expect(exit).toStrictEqual(
      Exit.succeed({
        backendUrl: "http://127.0.0.1:3000",
        shareOrigin: "http://localhost:5178",
        imagesOrigin: "https://local-dev.apollo.cdn-internal.corp.reintersect.com",
      }),
    );
  });

  it("refuses to guess when a deployment has no APP_DEPLOYMENT_ENV", async () => {
    const exit = await resolveOrigins(DEPLOYED_RUNTIME, {});

    expect(Exit.isFailure(exit)).toBe(true);
  });
});

const STACK_DASHBOARD_URL = "https://dashboard.feature-a1b2c3.reintersect.local:1355";

const resolveDashboard = async (build: DeploymentBuild, runtimeEnv: Record<string, string>) => {
  const { sharedDashboardOrigin } = await importDeployment(build);

  return Effect.runSyncExit(
    sharedDashboardOrigin.pipe(
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(runtimeEnv)))),
    ),
  );
};

describe("share app dashboard origin", () => {
  it("links the stack's dashboard in development", async () => {
    await expect(
      resolveDashboard(LOCAL_RUNTIME, { STACK_DASHBOARD_URL: `${STACK_DASHBOARD_URL}/` }),
    ).resolves.toStrictEqual(Exit.succeed(STACK_DASHBOARD_URL));
  });

  it("links the stack's dashboard from an undeployed build whose runtime drops empty values", async () => {
    await expect(
      resolveDashboard(DEPLOYED_RUNTIME, { STACK_DASHBOARD_URL }),
    ).resolves.toStrictEqual(Exit.succeed(STACK_DASHBOARD_URL));
  });

  it.each([
    { stage: "dev", origin: "https://dev.dashboard-internal.corp.reintersect.com" },
    { stage: "production", origin: "https://app.reintersect.com" },
  ])(
    "links the $stage deployment's dashboard, whatever the stack says",
    async ({ stage, origin }) => {
      await expect(
        resolveDashboard(
          { ...DEPLOYED_RUNTIME, APP_DEPLOYMENT_ENV: stage },
          { STACK_DASHBOARD_URL },
        ),
      ).resolves.toStrictEqual(Exit.succeed(origin));
    },
  );

  it.each([
    { runtime: LOCAL_RUNTIME, label: "development" },
    { runtime: DEPLOYED_RUNTIME, label: "an undeployed build" },
  ])("falls back to the local dashboard port in $label outside the stack", async ({ runtime }) => {
    await expect(resolveDashboard(runtime, {})).resolves.toStrictEqual(
      Exit.succeed("http://localhost:5173"),
    );
  });
});
