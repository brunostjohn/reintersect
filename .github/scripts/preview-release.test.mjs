import assert from "node:assert/strict";
import test from "node:test";
import { Effect } from "effect";
import {
  deployPreviewArtifact,
  verifyPreviewEdge,
  waitPreviewReady,
} from "./preview-url-release.mjs";

const RELEASE_SHA = "a".repeat(40);
const STAGING_ROOT = "staging.previews.corp.reintersect.com";
const CREDENTIALS = {
  CLOUDFLARE_API_TOKEN: "cloudflare-secret",
  CLOUDFLARE_ACCOUNT_ID: "account",
  PREVIEW_PROXY_SERVICE_SECRET: "service-secret",
  RAILWAY_DEPLOYMENT_ID: "exact-deployment",
  RAILWAY_PROJECT_TOKEN: "railway-secret",
};

test("deployment waits for exact backend readiness and never rebuilds or passes secrets in argv", async () => {
  const events = [];
  const record = (name) => (options) => Effect.sync(() => events.push({ name, options }));

  const { root, backendUrl } = await Effect.runPromise(
    deployPreviewArtifact({
      environment: "staging",
      releaseSha: RELEASE_SHA,
      env: CREDENTIALS,
      run: record("wrangler"),
      railway: record("railway"),
      readiness: record("readiness"),
      edge: record("edge"),
    }),
  );

  assert.equal(root, STAGING_ROOT);
  assert.equal(backendUrl, "https://dev.api-internal.corp.reintersect.com");
  assert.deepEqual(
    events.map(({ name }) => name),
    ["railway", "readiness", "wrangler", "wrangler", "readiness", "edge"],
  );
  assert.equal(events[0].options.deploymentId, "exact-deployment");
  const commands = events.filter(({ name }) => name === "wrangler");
  assert.equal(commands[0].options.input, '{"PREVIEW_PROXY_SERVICE_SECRET":"service-secret"}');
  assert.equal(commands[1].options.input, undefined);
  assert.deepEqual(commands[1].options.args, [
    "deploy",
    "dist/entrypoint.js",
    "--no-bundle",
    "--env",
    "staging",
  ]);
  assert.doesNotMatch(
    JSON.stringify(commands.map(({ options }) => options.args)),
    /service-secret|cloudflare-secret|railway-secret|dry-run|build/u,
  );
});

test("deployment refuses an environment the checked-in configuration does not own", async () => {
  const calls = [];
  const record = (name) => () => Effect.sync(() => calls.push(name));

  await assert.rejects(
    Effect.runPromise(
      deployPreviewArtifact({
        environment: "dev",
        releaseSha: RELEASE_SHA,
        env: CREDENTIALS,
        run: record("wrangler"),
        railway: record("railway"),
        readiness: record("readiness"),
        edge: record("edge"),
      }),
    ),
    /PREVIEW_ENVIRONMENT or RELEASE_SHA is invalid/u,
  );
  assert.deepEqual(calls, []);
});

test("failed backend readiness prevents any Worker mutation", async () => {
  const mutations = [];

  await assert.rejects(
    Effect.runPromise(
      deployPreviewArtifact({
        environment: "staging",
        releaseSha: RELEASE_SHA,
        env: CREDENTIALS,
        run: (command) => Effect.sync(() => mutations.push(command)),
        railway: () => Effect.void,
        readiness: () => Effect.fail(new Error("not-ready")),
      }),
    ),
    /not-ready/u,
  );
  assert.deepEqual(mutations, []);
});

test("readiness requires the current control contract and rejects missing authorization", async () => {
  await Effect.runPromise(
    waitPreviewReady({
      url: "https://api.reintersect.com/internal/previews/ready",
      releaseSha: RELEASE_SHA,
      serviceSecret: "service",
      fetcher: (_url, init) => {
        assert.equal(init.headers.authorization, "Bearer service");
        return Promise.resolve(Response.json({ releaseSha: RELEASE_SHA, contractVersion: 1 }));
      },
    }),
  );
  await assert.rejects(
    Effect.runPromise(
      waitPreviewReady({
        url: "https://api.reintersect.com/internal/previews/ready",
        releaseSha: RELEASE_SHA,
        fetcher: async () => new Response(null, { status: 401 }),
      }),
    ),
    /rejected/u,
  );
});

test("the edge check proves an unauthenticated navigation reaches the owning dashboard login", async () => {
  const preview = `https://smoke.${STAGING_ROOT}/`;
  await Effect.runPromise(
    verifyPreviewEdge({
      root: STAGING_ROOT,
      fetcher: (url, init) => {
        assert.equal(url.href, preview);
        assert.equal(init.headers["sec-fetch-mode"], "navigate");
        return Promise.resolve(Response.json({ error: "not_found" }, { status: 404 }));
      },
    }),
  );
  const login = new URL("/auth", "https://dev.dashboard-internal.corp.reintersect.com");
  login.searchParams.set("preview", preview);
  const rejected = [
    new Response(null, { status: 200 }),
    Response.json({ error: "forbidden" }, { status: 404 }),
    new Response(null, { status: 303, headers: { location: login.href } }),
  ];
  for (const reply of rejected) {
    await assert.rejects(
      Effect.runPromise(verifyPreviewEdge({ root: STAGING_ROOT, fetcher: async () => reply })),
      /not-found result/u,
    );
  }
});
