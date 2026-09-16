import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { ConfigProvider, Effect, Redacted } from "effect";
import { runCli, triggerRailwayDeploy, waitForRailwayDeployment } from "./railway-deploy.mjs";

const RELEASE_SHA = "a".repeat(40);
const IMAGE = `ghcr.io/reintersect/server:sha-${RELEASE_SHA}`;
const TOKEN = "railway-secret-token";

const makeHttpClient = (bodies) => {
  const calls = [];
  const httpClient = HttpClient.make((request) =>
    Effect.sync(() => {
      if (request.body._tag !== "Uint8Array") throw new Error("Expected a JSON request body.");
      const body = bodies.at(calls.length);
      if (body === undefined) throw new Error("Unexpected Railway request.");
      calls.push({
        body: JSON.parse(new TextDecoder().decode(request.body.body)),
        request,
      });
      return HttpClientResponse.fromWeb(
        request,
        new Response(JSON.stringify(body), {
          headers: { "Content-Type": "application/json" },
          status: 200,
        }),
      );
    }),
  );
  return { calls, httpClient };
};

const deployOptions = () => ({
  environmentId: "environment-id",
  image: IMAGE,
  projectToken: Redacted.make(TOKEN),
  region: "us-east4-eqdc4a",
  releaseSha: RELEASE_SHA,
  replicas: 2,
  serviceId: "service-id",
});

const withEnv = (entries) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(Object.entries(entries))));

const runWithHttpClient = (effect, httpClient) =>
  effect.pipe(Effect.provideService(HttpClient.HttpClient, httpClient), Effect.runPromise);

test("preview activation waits for its exact Railway deployment and rejects a failed deployment", async () => {
  const ready = makeHttpClient([{ data: { deployment: { id: "expected", status: "SUCCESS" } } }]);
  await runWithHttpClient(
    waitForRailwayDeployment({ deploymentId: "expected", projectToken: Redacted.make(TOKEN) }),
    ready.httpClient,
  );
  assert.deepEqual(ready.calls[0].body.variables, { id: "expected" });
  const failed = makeHttpClient([{ data: { deployment: { id: "expected", status: "FAILED" } } }]);
  await assert.rejects(
    runWithHttpClient(
      waitForRailwayDeployment({ deploymentId: "expected", projectToken: Redacted.make(TOKEN) }),
      failed.httpClient,
    ),
    /failed before preview/u,
  );
});

test("immutable images accept digests and full release SHA tags", async () => {
  const tagged = makeHttpClient([
    { data: { serviceInstanceUpdate: true } },
    { data: { serviceInstanceDeployV2: "tagged-deployment" } },
  ]);
  assert.equal(
    (await runWithHttpClient(triggerRailwayDeploy(deployOptions()), tagged.httpClient)).image,
    IMAGE,
  );
  const digestImage = `ghcr.io/reintersect/server@sha256:${"b".repeat(64)}`;
  const digest = makeHttpClient([
    { data: { serviceInstanceUpdate: true } },
    { data: { serviceInstanceDeployV2: "digest-deployment" } },
  ]);
  assert.equal(
    (
      await runWithHttpClient(
        triggerRailwayDeploy({
          ...deployOptions(),
          image: digestImage,
        }),
        digest.httpClient,
      )
    ).image,
    digestImage,
  );
  const mutable = makeHttpClient([]);
  await assert.rejects(
    runWithHttpClient(
      triggerRailwayDeploy({
        ...deployOptions(),
        image: "ghcr.io/reintersect/server:dev",
      }),
      mutable.httpClient,
    ),
    /sha256 digest or a tag containing the full release SHA/u,
  );
  assert.equal(mutable.calls.length, 0);
});

test("deployment preserves replicas, triggers Railway, and exits without polling", async () => {
  const { calls, httpClient } = makeHttpClient([
    { data: { serviceInstanceUpdate: true } },
    { data: { serviceInstanceDeployV2: "deployment-id" } },
  ]);
  const result = await runWithHttpClient(triggerRailwayDeploy(deployOptions()), httpClient);
  assert.deepEqual(result, { deploymentId: "deployment-id", image: IMAGE });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].body.variables.input, {
    multiRegionConfig: { "us-east4-eqdc4a": { numReplicas: 2 } },
    source: { image: IMAGE },
  });
  assert.match(calls[1].body.query, /serviceInstanceDeployV2/u);
  assert.equal(calls[0].request.headers["project-access-token"], TOKEN);
  assert.equal(calls[0].request.headers.authorization, undefined);
});

test("an unconfirmed update fails before triggering a deployment", async () => {
  const { calls, httpClient } = makeHttpClient([{ data: { serviceInstanceUpdate: false } }]);
  await assert.rejects(
    runWithHttpClient(triggerRailwayDeploy(deployOptions()), httpClient),
    /did not confirm/u,
  );
  assert.equal(calls.length, 1);
});

test("an empty deployment ID is rejected", async () => {
  const { httpClient } = makeHttpClient([
    { data: { serviceInstanceUpdate: true } },
    { data: { serviceInstanceDeployV2: "" } },
  ]);
  await assert.rejects(
    runWithHttpClient(triggerRailwayDeploy(deployOptions()), httpClient),
    /invalid response/u,
  );
});

test("GraphQL failures redact the token", async () => {
  const { httpClient } = makeHttpClient([
    { errors: [{ message: `credential ${TOKEN} rejected` }] },
  ]);
  await assert.rejects(
    runWithHttpClient(triggerRailwayDeploy(deployOptions()), httpClient),
    (error) => {
      assert.match(error.message, /\[redacted\]/u);
      assert.doesNotMatch(error.message, new RegExp(TOKEN, "u"));
      return true;
    },
  );
});

test("CLI writes the accepted deployment ID for workflow reporting", async () => {
  const directory = await mkdtemp(join(tmpdir(), "railway-deploy-"));
  const outputPath = join(directory, "github-output");
  const { httpClient } = makeHttpClient([
    { data: { serviceInstanceUpdate: true } },
    { data: { serviceInstanceDeployV2: "deployment-id" } },
  ]);
  try {
    await runWithHttpClient(
      runCli.pipe(
        withEnv({
          ENVIRONMENT_ID: "environment-id",
          GITHUB_OUTPUT: outputPath,
          IMAGE_REF: IMAGE,
          RAILWAY_PROJECT_TOKEN: TOKEN,
          REGION: "us-east4-eqdc4a",
          RELEASE_SHA,
          REPLICAS: "2",
          SERVICE_ID: "service-id",
        }),
      ),
      httpClient,
    );
    const output = await readFile(outputPath, "utf8");
    assert.match(output, /deployment_id=deployment-id/u);
    assert.match(output, new RegExp(`target_image=${IMAGE}`, "u"));
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});
