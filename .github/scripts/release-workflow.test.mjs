import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const WORKFLOW_PATH = new URL("../workflows/push.yml", import.meta.url);
const ROOT_TURBO_PATH = new URL("../../turbo.json", import.meta.url);
const BACKEND_TURBO_PATH = new URL("../../apps/backend/turbo.json", import.meta.url);
const WORKER_TURBO_PATH = new URL("../../apps/background-jobs/turbo.json", import.meta.url);
const DASHBOARD_TURBO_PATH = new URL("../../apps/dashboard/turbo.json", import.meta.url);
const LANDING_TURBO_PATH = new URL("../../apps/landing/turbo.json", import.meta.url);
const MEMO_TURBO_PATH = new URL("../../apps/memo/turbo.json", import.meta.url);
const DASHBOARD_VERCEL_PATH = new URL("../../apps/dashboard/vercel.json", import.meta.url);
const LANDING_VERCEL_PATH = new URL("../../apps/landing/vercel.json", import.meta.url);
const MEMO_VERCEL_PATH = new URL("../../apps/memo/vercel.json", import.meta.url);
const execute = promisify(execFile);

const readWorkflow = () => readFile(WORKFLOW_PATH, "utf8");
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));

const jobSection = (workflow, jobId) => {
  const start = workflow.indexOf(`\n  ${jobId}:\n`);
  assert.notEqual(start, -1, `Missing ${jobId} job.`);
  const next = workflow.slice(start + 1).search(/\n {2}[a-z][a-z0-9-]+:\n/u);
  return next === -1 ? workflow.slice(start) : workflow.slice(start, start + 1 + next);
};

const assertOrdered = (source, values) => {
  const positions = values.map((value) => source.indexOf(value));
  assert.ok(
    positions.every((position) => position >= 0),
    `Missing ordered value: ${values}`,
  );
  assert.deepEqual(
    positions,
    positions.toSorted((left, right) => left - right),
  );
};

test("all runtime preparation completes before migration or activation", async () => {
  const workflow = await readWorkflow();
  const migration = jobSection(workflow, "migrate-monorepo");
  assert.match(
    migration,
    /\[optimize_ci, sdk-release-policy, prepare-sdk, prepare-backend, prepare-worker, prepare-web\]/u,
  );
  assert.match(migration, /needs\.prepare-backend\.result == 'success'/u);
  assert.match(migration, /needs\.prepare-worker\.result == 'success'/u);
  assert.match(migration, /needs\.prepare-web\.result == 'success'/u);
  assertOrdered(migration, ["Apply Prisma migrations", "Reconcile Meilisearch configuration"]);
  assert.doesNotMatch(migration, /download-artifact|VERCEL_PHASE|railway-deploy/u);
  assert.doesNotMatch(workflow, /echo "INFISICAL_TOKEN=/u);

  const webPreparation = jobSection(workflow, "prepare-web");
  assertOrdered(webPreparation, [
    "Build and validate Vercel artifact",
    "Package Vercel artifact",
    "Upload Vercel artifact",
  ]);
  assert.match(webPreparation, /vercel-\$\{\{ matrix\.app \}\}\.tgz/u);
  assert.match(webPreparation, /tar -C "\.vercel" -czf/u);
  assert.doesNotMatch(webPreparation, /infisical run.*vercel-release/u);

  for (const jobId of ["prepare-backend", "prepare-worker", "prepare-web"]) {
    const preparation = jobSection(workflow, jobId);
    assert.doesNotMatch(preparation, /prisma migrate deploy|meiliConfigure|railway-deploy/u);
    assert.doesNotMatch(preparation, /VERCEL_PHASE: deploy/u);
  }

  for (const jobId of ["prepare-backend", "prepare-worker"]) {
    const preparation = jobSection(workflow, jobId);
    assert.match(preparation, /\^sha256:\[0-9a-f\]\{64\}\$/u);
  }
});

test("runtime activation tolerates a skipped optional SDK preparation", async () => {
  const workflow = await readWorkflow();
  const migration = jobSection(workflow, "migrate-monorepo");
  assert.match(migration, /needs\.sdk-release-policy\.outputs\.release_required != 'true'/u);
  assert.match(migration, /needs\.prepare-sdk\.result == 'success'/u);

  const activations = [
    ["deploy-web", "prepare-web"],
    ["deploy-backend", "prepare-backend"],
    ["deploy-worker", "prepare-worker"],
  ];
  for (const [jobId, preparationJobId] of activations) {
    const activation = jobSection(workflow, jobId);
    assert.match(activation, /if: \|\n\s+always\(\)/u);
    assert.match(activation, new RegExp(`needs\\.${preparationJobId}\\.result == 'success'`, "u"));
    assert.match(activation, /needs\.migrate-monorepo\.result == 'success'/u);
  }
});

test("Vercel artifacts preserve symlinks through the workflow tar handoff", async () => {
  const directory = await mkdtemp(join(tmpdir(), "vercel-artifact-"));
  const source = join(directory, "source", ".vercel");
  const restored = join(directory, "restored", ".vercel");
  const archive = join(directory, "vercel.tgz");
  try {
    await mkdir(join(source, "output", "functions", "catchall.func"), { recursive: true });
    await writeFile(join(source, "output", "functions", "catchall.func", "index.js"), "export {};");
    await symlink("catchall.func", join(source, "output", "functions", "index.func"));
    await execute("tar", ["-C", source, "-czf", archive, "output"]);
    await mkdir(restored, { recursive: true });
    await execute("tar", ["-xzf", archive, "-C", restored]);
    assert.equal(
      await readFile(join(restored, "output", "functions", "index.func", "index.js"), "utf8"),
      "export {};",
    );
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});

test("Railway activation uses prepared immutable images after migration", async () => {
  const workflow = await readWorkflow();
  const backend = jobSection(workflow, "deploy-backend");
  const worker = jobSection(workflow, "deploy-worker");
  assert.match(backend, /needs: \[prepare-backend, migrate-monorepo\]/u);
  assert.match(worker, /needs: \[prepare-worker, migrate-monorepo\]/u);
  assert.match(backend, /IMAGE_REF: \$\{\{ needs\.prepare-backend\.outputs\.image_ref \}\}/u);
  assert.match(worker, /IMAGE_REF: \$\{\{ needs\.prepare-worker\.outputs\.image_ref \}\}/u);
  assert.match(backend, /node \.github\/scripts\/railway-deploy\.mjs/u);
  assert.match(worker, /node \.github\/scripts\/railway-deploy\.mjs/u);
  assert.match(backend, /RAILWAY_PROJECT_TOKEN:/u);
  assert.match(worker, /RAILWAY_PROJECT_TOKEN:/u);
  assert.match(backend, /pnpm --filter reintersect install --prod --frozen-lockfile/u);
  assert.match(worker, /pnpm --filter reintersect install --prod --frozen-lockfile/u);
  assert.doesNotMatch(workflow, /RAILWAY_API_TOKEN/u);
  assert.doesNotMatch(workflow, /serviceInstanceUpdate\(/u);
  assert.doesNotMatch(workflow, /pnpm run deploy:(dev|prod)/u);
});

test("web activation uses prepared artifacts after migration", async () => {
  const workflow = await readWorkflow();
  const web = jobSection(workflow, "deploy-web");
  assert.match(web, /name: Deploy \$\{\{ matrix\.app \}\}/u);
  assert.match(web, /needs: \[prepare-web, migrate-monorepo\]/u);
  assert.match(web, /app: \[dashboard, landing, memo\]/u);
  assert.match(web, /name: vercel-\$\{\{ matrix\.app \}\}-\$\{\{ github\.sha \}\}/u);
  assert.match(web, /VERCEL_APP: \$\{\{ matrix\.app \}\}/u);
  assert.match(web, /VERCEL_PHASE: deploy/u);
  assertOrdered(web, [
    "Download Vercel artifact",
    "Restore Vercel artifact",
    "Deploy Vercel artifact",
  ]);
  assert.match(web, /mkdir -p "\.vercel"/u);
  assert.match(web, /-C "\.vercel"/u);
  assert.doesNotMatch(web, /prisma migrate deploy|meiliConfigure|railway-deploy/u);
});

test("release preparation preserves content-addressed cache boundaries", async () => {
  const workflow = await readWorkflow();
  const preparations = [
    ["prepare-backend", "reintersect/apps/backend/Dockerfile"],
    ["prepare-worker", "reintersect/apps/background-jobs/Dockerfile"],
  ];

  for (const [jobId, dockerCacheKey] of preparations) {
    const preparation = jobSection(workflow, jobId);
    assert.match(preparation, /uses: useblacksmith\/setup-docker-builder@v2/u);
    assert.match(preparation, new RegExp(`cache-key: ${dockerCacheKey}`, "u"));
    assert.match(preparation, /uses: actions\/cache@v5/u);
    assert.match(
      preparation,
      /key: \$\{\{ runner\.os \}\}-pnpm-store-\$\{\{ hashFiles\('pnpm-lock\.yaml'\) \}\}/u,
    );
    assert.match(preparation, /run: pnpm install --frozen-lockfile/u);
    assert.match(preparation, /RAILWAY_GIT_COMMIT_SHA: \$\{\{ github\.sha \}\}/u);
  }

  const [root, backend, worker, dashboard, landing, memo] = await Promise.all(
    [
      ROOT_TURBO_PATH,
      BACKEND_TURBO_PATH,
      WORKER_TURBO_PATH,
      DASHBOARD_TURBO_PATH,
      LANDING_TURBO_PATH,
      MEMO_TURBO_PATH,
    ].map(readJson),
  );
  for (const config of [backend, worker]) {
    assert.ok(config.tasks.build.env.includes("RAILWAY_GIT_COMMIT_SHA"));
  }
  for (const config of [root, dashboard, landing, memo]) {
    assert.ok(config.tasks.build.outputs.includes(".vercel/output/**"));
    assert.equal(config.tasks.build.outputs.includes(".vercel/**"), false);
  }
});

test("SDK publication waits for all runtime activation", async () => {
  const workflow = await readWorkflow();
  const publishSdk = jobSection(workflow, "publish-sdk");
  assert.match(
    publishSdk,
    /\[sdk-release-policy, prepare-sdk, migrate-monorepo, deploy-web, deploy-backend, deploy-worker\]/u,
  );
  assert.match(publishSdk, /needs\.migrate-monorepo\.result == 'success'/u);
  assert.match(publishSdk, /needs\.deploy-web\.result == 'success'/u);
  assert.match(publishSdk, /needs\.deploy-backend\.result == 'success'/u);
  assert.match(publishSdk, /needs\.deploy-worker\.result == 'success'/u);
});

test("Vercel disables only dev and main Git deployments", async () => {
  const configs = await Promise.all(
    [DASHBOARD_VERCEL_PATH, LANDING_VERCEL_PATH, MEMO_VERCEL_PATH].map(readJson),
  );
  for (const config of configs) {
    assert.deepEqual(config.git.deploymentEnabled, { dev: false, main: false });
  }
});
