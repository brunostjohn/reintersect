import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Effect } from "effect";
import {
  buildVercelApp,
  createVercelBuildCommands,
  createVercelDeployCommand,
  deployVercelApp,
} from "./vercel-release.mjs";

const RELEASE_SHA = "a".repeat(40);
const ENV = {
  VERCEL_TEAM_ID: "team-id",
  VERCEL_TOKEN: "vercel-secret-token",
};

test("Vercel CLI version is pinned", async () => {
  const source = await readFile(new URL("./vercel-release.mjs", import.meta.url), "utf8");
  assert.match(source, /const VERCEL_CLI_PACKAGE = "vercel@59\.1\.4";/u);
  assert.match(source, /\["dlx", VERCEL_CLI_PACKAGE, \.\.\.args\]/u);
});

test("production build preparation stops before deployment", () => {
  const plan = Effect.runSync(
    createVercelBuildCommands({
      app: "dashboard",
      environment: "production",
      releaseSha: RELEASE_SHA,
    }),
  );
  assert.equal(plan.cwd, ".");
  assert.deepEqual(plan.commands, [
    ["project", "inspect", "dashboard", "--non-interactive"],
    ["pull", "--yes", "--environment=production"],
    ["build", "--prod"],
  ]);
  assert.equal(plan.commands.flat().includes("deploy"), false);
});

test("staging build preparation targets the existing custom environment", () => {
  const plan = Effect.runSync(
    createVercelBuildCommands({
      app: "memo",
      environment: "staging",
      releaseSha: RELEASE_SHA,
    }),
  );
  assert.equal(plan.cwd, ".");
  assert.deepEqual(plan.commands[0], ["project", "inspect", "memo", "--non-interactive"]);
  assert.deepEqual(plan.commands[1], ["pull", "--yes", "--environment=staging"]);
  assert.deepEqual(plan.commands[2], ["build", "--target=staging"]);
});

test("the share app builds and deploys through its own Vercel project", () => {
  const plan = Effect.runSync(
    createVercelBuildCommands({
      app: "shared",
      environment: "production",
      releaseSha: RELEASE_SHA,
    }),
  );
  assert.deepEqual(plan.commands[0], ["project", "inspect", "shared", "--non-interactive"]);
  assert.deepEqual(plan.commands[2], ["build", "--prod"]);

  const calls = [];
  Effect.runSync(
    buildVercelApp({
      app: "shared",
      env: ENV,
      environment: "staging",
      head: () => Effect.succeed(`${RELEASE_SHA}\n`),
      releaseSha: RELEASE_SHA,
      run: (call) =>
        Effect.sync(() => {
          calls.push(call);
          return "ok\n";
        }),
    }),
  );
  assert.ok(calls.every(({ env }) => env.VERCEL_PROJECT_ID === "shared"));
});

test("preflight validates the prebuilt deployment without activation", () => {
  assert.deepEqual(
    Effect.runSync(
      createVercelDeployCommand({
        app: "landing",
        dryRun: true,
        environment: "staging",
        releaseSha: RELEASE_SHA,
      }),
    ).args,
    [
      "deploy",
      "--yes",
      "--prebuilt",
      "--archive=tgz",
      "--target=staging",
      "--meta",
      `releaseSha=${RELEASE_SHA}`,
      "--dry",
    ],
  );
});

test("deployment activates the prepared environment without rebuilding", () => {
  assert.deepEqual(
    Effect.runSync(
      createVercelDeployCommand({
        app: "dashboard",
        environment: "production",
        releaseSha: RELEASE_SHA,
      }),
    ).args,
    [
      "deploy",
      "--yes",
      "--prebuilt",
      "--archive=tgz",
      "--prod",
      "--no-wait",
      "--meta",
      `releaseSha=${RELEASE_SHA}`,
    ],
  );
  assert.deepEqual(
    Effect.runSync(
      createVercelDeployCommand({
        app: "landing",
        environment: "staging",
        releaseSha: RELEASE_SHA,
      }),
    ).args,
    [
      "deploy",
      "--yes",
      "--prebuilt",
      "--archive=tgz",
      "--target=staging",
      "--no-wait",
      "--meta",
      `releaseSha=${RELEASE_SHA}`,
    ],
  );
});

test("only known apps, environments, and full SHAs are accepted", () => {
  assert.throws(
    () =>
      Effect.runSync(
        createVercelBuildCommands({
          app: "backend",
          environment: "staging",
          releaseSha: RELEASE_SHA,
        }),
      ),
    /dashboard, landing, memo, or shared/u,
  );
  assert.throws(
    () =>
      Effect.runSync(
        createVercelBuildCommands({
          app: "dashboard",
          environment: "preview",
          releaseSha: RELEASE_SHA,
        }),
      ),
    /staging or production/u,
  );
  assert.throws(
    () =>
      Effect.runSync(
        createVercelBuildCommands({
          app: "dashboard",
          environment: "production",
          releaseSha: RELEASE_SHA.slice(0, 7),
        }),
      ),
    /full Git SHA/u,
  );
});

test("build verifies provider identity and normalizes the app project", () => {
  const calls = [];
  const result = Effect.runSync(
    buildVercelApp({
      app: "dashboard",
      env: ENV,
      environment: "staging",
      head: () => Effect.succeed(`${RELEASE_SHA}\n`),
      releaseSha: RELEASE_SHA,
      run: (call) =>
        Effect.sync(() => {
          calls.push(call);
          return "ok\n";
        }),
    }),
  );
  assert.equal(calls.length, 4);
  assert.ok(calls.every(({ cwd }) => cwd === "."));
  assert.ok(calls.every(({ args }) => !args.includes(ENV.VERCEL_TOKEN)));
  assert.ok(calls.every(({ env }) => env.VERCEL_ORG_ID === ENV.VERCEL_TEAM_ID));
  assert.ok(calls.every(({ env }) => env.VERCEL_PROJECT_ID === "dashboard"));
  assert.deepEqual(
    calls.map(({ args }) => args[0]),
    ["project", "pull", "build", "deploy"],
  );
  assert.ok(calls.at(-1).args.includes("--dry"));
  assert.equal(calls.at(-1).stdout, "ignore");
  assert.deepEqual(result, {
    app: "dashboard",
    artifactPath: ".vercel/output",
    environment: "staging",
    releaseSha: RELEASE_SHA,
  });
});

test("missing provider identity fails before executing commands", () => {
  const called = { value: false };
  assert.throws(
    () =>
      Effect.runSync(
        buildVercelApp({
          app: "dashboard",
          env: {},
          environment: "staging",
          head: () => Effect.succeed(`${RELEASE_SHA}\n`),
          releaseSha: RELEASE_SHA,
          run: () =>
            Effect.sync(() => {
              called.value = true;
              return "";
            }),
        }),
      ),
    /VERCEL_TOKEN is required/u,
  );
  assert.equal(called.value, false);
});

test("deployment requires a URL from Vercel", () => {
  assert.throws(
    () =>
      Effect.runSync(
        deployVercelApp({
          app: "landing",
          env: ENV,
          environment: "staging",
          head: () => Effect.succeed(`${RELEASE_SHA}\n`),
          releaseSha: RELEASE_SHA,
          run: () => Effect.succeed("not-a-url"),
        }),
      ),
    /deployment URL/u,
  );
});

test("deployment extracts the URL from informational output", () => {
  const result = Effect.runSync(
    deployVercelApp({
      app: "landing",
      env: ENV,
      environment: "staging",
      head: () => Effect.succeed(`${RELEASE_SHA}\n`),
      releaseSha: RELEASE_SHA,
      run: () => Effect.succeed("Inspecting project\nhttps://landing-release.vercel.app\n"),
    }),
  );
  assert.equal(result.deploymentUrl, "https://landing-release.vercel.app");
});

test("both phases reject metadata that does not match the checkout", () => {
  const options = {
    app: "landing",
    env: ENV,
    environment: "staging",
    head: () => Effect.succeed(`${"b".repeat(40)}\n`),
    releaseSha: RELEASE_SHA,
    run: () => Effect.succeed("https://landing-release.vercel.app"),
  };
  assert.throws(() => Effect.runSync(buildVercelApp(options)), /match the checked-out commit/u);
  assert.throws(() => Effect.runSync(deployVercelApp(options)), /match the checked-out commit/u);
});
