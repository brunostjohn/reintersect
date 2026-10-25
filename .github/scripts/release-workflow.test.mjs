import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const WORKFLOW_PATH = new URL("../workflows/push.yml", import.meta.url);
const PR_WORKFLOW_PATH = new URL("../workflows/pr.yml", import.meta.url);
const ROOT_TURBO_PATH = new URL("../../turbo.json", import.meta.url);
const BACKEND_TURBO_PATH = new URL("../../apps/backend/turbo.json", import.meta.url);
const WORKER_TURBO_PATH = new URL("../../apps/background-jobs/turbo.json", import.meta.url);
const DASHBOARD_TURBO_PATH = new URL("../../apps/dashboard/turbo.json", import.meta.url);
const LANDING_TURBO_PATH = new URL("../../apps/landing/turbo.json", import.meta.url);
const MEMO_TURBO_PATH = new URL("../../apps/memo/turbo.json", import.meta.url);
const SHARED_TURBO_PATH = new URL("../../apps/shared/turbo.json", import.meta.url);
const DASHBOARD_VERCEL_PATH = new URL("../../apps/dashboard/vercel.json", import.meta.url);
const LANDING_VERCEL_PATH = new URL("../../apps/landing/vercel.json", import.meta.url);
const MEMO_VERCEL_PATH = new URL("../../apps/memo/vercel.json", import.meta.url);
const SHARED_VERCEL_PATH = new URL("../../apps/shared/vercel.json", import.meta.url);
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

test("worker telemetry distinguishes stages without changing application dev mode", async () => {
  const workflow = await readWorkflow();
  const worker = jobSection(workflow, "prepare-worker");
  assert.doesNotMatch(worker, /APP_ENV=/u);
  const dockerfile = await readFile(
    new URL("../../apps/background-jobs/Dockerfile", import.meta.url),
    "utf8",
  );
  assert.match(dockerfile, /ARG APP_ENV=production\nENV APP_ENV=\$\{APP_ENV\}/u);

  const environmentModule = new URL(
    "../../apps/background-jobs/src/instrumentEnvironment.ts",
    import.meta.url,
  ).href;
  for (const [stage, appEnv, expected] of [
    ["dev", "production", "development"],
    ["staging", "production", "development"],
    ["local-dev", "production", "development"],
    ["production", "development", "production"],
    [undefined, "production", "production"],
    [undefined, "development", "development"],
  ]) {
    const { stdout } = await execute(
      process.execPath,
      [
        "--experimental-strip-types",
        "--input-type=module",
        "--eval",
        `import { SENTRY_ENVIRONMENT } from ${JSON.stringify(environmentModule)}; process.stdout.write(SENTRY_ENVIRONMENT);`,
      ],
      { env: { ...process.env, APP_STAGE: stage, APP_ENV: appEnv } },
    );
    assert.equal(stdout, expected, `APP_STAGE=${stage}, APP_ENV=${appEnv}`);
  }
});

test("all runtime preparation completes before migration or activation", async () => {
  const workflow = await readWorkflow();
  const migration = jobSection(workflow, "migrate-monorepo");
  assert.match(
    migration,
    /\[optimize_ci, sdk-release-policy, prepare-sdk, prepare-backend, prepare-worker, prepare-web, prepare-preview-url-proxy\]/u,
  );
  assert.match(migration, /needs\.prepare-backend\.result == 'success'/u);
  assert.match(migration, /needs\.prepare-worker\.result == 'success'/u);
  assert.match(migration, /needs\.prepare-web\.result == 'success'/u);
  assert.match(migration, /needs\.prepare-preview-url-proxy\.result == 'success'/u);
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

  for (const jobId of [
    "prepare-backend",
    "prepare-worker",
    "prepare-web",
    "prepare-preview-url-proxy",
    "prepare-rsvp-mail-worker",
  ]) {
    const preparation = jobSection(workflow, jobId);
    assert.doesNotMatch(preparation, /prisma migrate deploy|meiliConfigure|railway-deploy\.mjs/u);
    assert.doesNotMatch(preparation, /VERCEL_PHASE: deploy/u);
  }

  for (const jobId of ["prepare-backend", "prepare-worker"]) {
    const preparation = jobSection(workflow, jobId);
    assert.match(preparation, /\^sha256:\[0-9a-f\]\{64\}\$/u);
  }
});

test("only the share app build receives the real ISR bypass token", async () => {
  const workflow = await readWorkflow();
  const webPreparation = jobSection(workflow, "prepare-web");
  assert.match(
    webPreparation,
    /if \[ "\$VERCEL_APP" = "shared" \]; then\n\s+SHARED_ISR_BYPASS_TOKEN="\$\(pnpm infisical secrets get SHARED_ISR_BYPASS_TOKEN /u,
  );
  assert.match(webPreparation, /echo "::add-mask::\$SHARED_ISR_BYPASS_TOKEN"/u);
  assertOrdered(webPreparation, [
    "infisical secrets get SHARED_ISR_BYPASS_TOKEN",
    "export SHARED_ISR_BYPASS_TOKEN",
    "node .github/scripts/vercel-release.mjs",
  ]);
  assert.doesNotMatch(jobSection(workflow, "deploy-web"), /SHARED_ISR_BYPASS_TOKEN/u);

  const pr = await readFile(new URL("../workflows/pr.yml", import.meta.url), "utf8");
  const prBuild = jobSection(pr, "build-monorepo");
  const [, placeholder] = prBuild.match(/SHARED_ISR_BYPASS_TOKEN: (\S+)\n/u) ?? [];
  assert.ok(placeholder !== undefined && placeholder.length >= 32);
  assert.match(
    prBuild,
    /pnpm exec bun packages\/dev-stack\/src\/checks-cli\.ts build --ci --read-plan "\$RUNNER_TEMP\/unit-test-plan\.json"/u,
  );
  assert.match(prBuild, /uses: actions\/download-artifact@v\d+/u);
  assert.match(prBuild, /name: unit-test-plan/u);
  assert.equal(workflow.includes(placeholder), false);
});

test("the share app build sees the deployment environment its CSP and bundle derive from", async () => {
  const shared = await readJson(SHARED_TURBO_PATH);
  for (const name of ["APP_DEPLOYMENT_ENV", "CI", "VERCEL"]) {
    assert.ok(shared.tasks.build.env.includes(name));
  }

  const pr = await readFile(new URL("../workflows/pr.yml", import.meta.url), "utf8");
  assert.match(jobSection(pr, "build-monorepo"), /APP_DEPLOYMENT_ENV: \S+\n/u);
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
    ["deploy-preview-url-proxy", "prepare-preview-url-proxy"],
    ["deploy-rsvp-mail-worker", "prepare-rsvp-mail-worker"],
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
  assert.match(backend, /needs: \[prepare-backend, migrate-monorepo, deploy-voice-service\]/u);
  assert.match(worker, /needs: \[prepare-worker, migrate-monorepo, deploy-voice-service\]/u);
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
  assert.match(web, /app: \[dashboard, landing, memo, shared\]/u);
  assert.match(jobSection(workflow, "prepare-web"), /app: \[dashboard, landing, memo, shared\]/u);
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
    assert.match(preparation, /\n {4}timeout-minutes: 23\n/u);
    assert.match(preparation, /uses: useblacksmith\/setup-docker-builder@v2/u);
    assert.match(preparation, new RegExp(`cache-key: ${dockerCacheKey}`, "u"));
    assert.match(preparation, /uses: actions\/cache@v5/u);
    assert.match(
      preparation,
      /key: \$\{\{ runner\.os \}\}-pnpm-store-\$\{\{ hashFiles\('pnpm-lock\.yaml'\) \}\}/u,
    );
    assert.match(preparation, /run: pnpm install --frozen-lockfile/u);
    assert.match(preparation, /RAILWAY_GIT_COMMIT_SHA: \$\{\{ github\.sha \}\}/u);
    assertOrdered(preparation, [
      "uses: useblacksmith/setup-docker-builder@v2",
      "uses: useblacksmith/build-push-action@v2",
      "id: immutable-image",
      "name: Bound Docker build cache",
    ]);
    assert.match(
      preparation,
      /name: Bound Docker build cache\n {8}continue-on-error: true\n {8}timeout-minutes: 3\n {8}run: docker buildx prune --force --all --max-used-space 10gb/u,
    );
  }
  assert.equal(workflow.match(/run: docker buildx prune/gu)?.length, preparations.length);

  const [root, backend, worker, dashboard, landing, memo, shared] = await Promise.all(
    [
      ROOT_TURBO_PATH,
      BACKEND_TURBO_PATH,
      WORKER_TURBO_PATH,
      DASHBOARD_TURBO_PATH,
      LANDING_TURBO_PATH,
      MEMO_TURBO_PATH,
      SHARED_TURBO_PATH,
    ].map(readJson),
  );
  for (const config of [backend, worker]) {
    assert.ok(config.tasks.build.env.includes("RAILWAY_GIT_COMMIT_SHA"));
  }
  for (const config of [root, dashboard, landing, memo, shared]) {
    assert.ok(config.tasks.build.outputs.includes(".vercel/output/**"));
    assert.equal(config.tasks.build.outputs.includes(".vercel/**"), false);
  }
});

test("SDK publication waits for all runtime activation", async () => {
  const workflow = await readWorkflow();
  const publishSdk = jobSection(workflow, "publish-sdk");
  assert.match(
    publishSdk,
    /\[sdk-release-policy, prepare-sdk, migrate-monorepo, deploy-web, deploy-backend, deploy-worker, deploy-preview-url-proxy\]/u,
  );
  assert.match(publishSdk, /needs\.migrate-monorepo\.result == 'success'/u);
  assert.match(publishSdk, /needs\.deploy-web\.result == 'success'/u);
  assert.match(publishSdk, /needs\.deploy-backend\.result == 'success'/u);
  assert.match(publishSdk, /needs\.deploy-worker\.result == 'success'/u);
  assert.match(publishSdk, /needs\.deploy-preview-url-proxy\.result == 'success'/u);
});

test("the SDK publication gate passes without an SDK release but publishes only a prepared one", async () => {
  const workflow = await readWorkflow();
  const publishSdk = jobSection(workflow, "publish-sdk");
  assert.doesNotMatch(publishSdk, /release_required == 'true'/u);
  assert.match(
    publishSdk,
    /needs\.sdk-release-policy\.outputs\.release_required != 'true' \|\| needs\.prepare-sdk\.result == 'success'/u,
  );
  assert.match(
    publishSdk,
    /SDK_RELEASED: \$\{\{ needs\.prepare-sdk\.outputs\.should_publish == 'true' \}\}/u,
  );
  const publishSteps =
    publishSdk.match(/if: .*\n\s+run: \|\n\s+set -o pipefail\n\s+npm publish/gu) ?? [];
  assert.equal(publishSteps.length, 2);
  for (const step of publishSteps) assert.match(step, /env\.SDK_RELEASED == 'true'/u);
});

test("dependent packages pin the released SDK on dev and the source SDK on main", async () => {
  const workflow = await readWorkflow();
  const policy = jobSection(workflow, "sdk-release-policy");
  assert.match(policy, /pinned_version: \$\{\{ steps\.pinned\.outputs\.version \}\}/u);
  assertOrdered(policy, ['if [ "$RELEASE_REQUIRED" = "true" ]', 'elif [ "$BRANCH" = "main" ]']);
});

test("create-reintersect publishes only after the SDK version it pins", async () => {
  const workflow = await readWorkflow();
  const preparation = jobSection(workflow, "prepare-create-reintersect");
  const publication = jobSection(workflow, "publish-create-reintersect");
  assert.match(
    preparation,
    /needs\.sdk-release-policy\.outputs\.pinned_version != '' \|\| needs\.sdk-release-policy\.outputs\.create_reintersect_release == 'true'/u,
  );
  assert.match(
    preparation,
    /PINNED_VERSION: \$\{\{ needs\.sdk-release-policy\.outputs\.pinned_version \}\}/u,
  );
  assert.match(preparation, /echo "REINTERSECT_SDK_VERSION=\$VERSION" >> "\$GITHUB_ENV"/u);
  assert.match(preparation, /npm view "@reintersect\/sdk@\$REINTERSECT_SDK_VERSION"/u);
  assertOrdered(preparation, [
    "Resolve pinned SDK version",
    "Stage create-reintersect version",
    "Check npm registry",
    "Validate create-reintersect",
    "Build create-reintersect",
    "Pack create-reintersect",
  ]);
  assert.match(publication, /\[prepare-create-reintersect, publish-sdk\]/u);
  assert.match(publication, /needs\.publish-sdk\.result == 'success'/u);
  assert.match(publication, /--tag staging/u);
});

test("every npm publish passes when npm already has the version and fails on anything else", async () => {
  const workflow = await readWorkflow();
  const publishes =
    workflow
      .match(/run: \|\n(?: +.*\n){1,5}/gu)
      ?.filter((block) => block.includes("npm publish")) ?? [];
  assert.equal(publishes.length, 6);
  for (const block of publishes) {
    assertOrdered(block, [
      "set -o pipefail",
      "npm publish",
      '| tee "$RUNNER_TEMP/npm-publish.log" || {',
      'grep -q "cannot publish over the previously published versions" "$RUNNER_TEMP/npm-publish.log"',
    ]);
  }
});

test("pushes detect a create-reintersect version increase and pull requests enforce it", async () => {
  const workflow = await readWorkflow();
  const policy = jobSection(workflow, "sdk-release-policy");
  assert.match(
    policy,
    /create_reintersect_release: \$\{\{ steps\.create_reintersect\.outputs\.release_required \}\}/u,
  );
  assert.match(
    policy,
    /create-reintersect-release-policy\.mjs check-push "\$BEFORE_SHA" "\$HEAD_SHA"/u,
  );

  const pullRequest = jobSection(await readFile(PR_WORKFLOW_PATH, "utf8"), "sdk-release-policy");
  assertOrdered(pullRequest, [
    "node --test .github/scripts/create-reintersect-release-policy.test.mjs",
    'create-reintersect-release-policy.mjs check-pr "$BASE_SHA" "$HEAD_SHA"',
  ]);
});

test("the reintersect CLI publishes the pinned SDK version after a smoke run", async () => {
  const workflow = await readWorkflow();
  const publication = jobSection(workflow, "publish-reintersect-cli");
  assert.match(publication, /\[sdk-release-policy, publish-sdk\]/u);
  assert.match(publication, /needs\.publish-sdk\.result == 'success'/u);
  assert.match(publication, /needs\.sdk-release-policy\.outputs\.pinned_version != ''/u);
  assert.match(publication, /dependencies\.@reintersect\/sdk=\$SDK_VERSION/u);
  assertOrdered(publication, [
    "Check npm registry",
    "Pack reintersect",
    "Smoke-test reintersect",
    "Publish staging reintersect",
    "Publish production reintersect",
  ]);
  assert.match(publication, /reintersect --version\)" = "\$SDK_VERSION"/u);
  assert.match(publication, /for attempt in \$\(seq 1 18\)/u);
  assert.match(publication, /--prefer-online/u);
  assert.match(publication, /--tag staging/u);
});

test("Vercel disables only dev and main Git deployments", async () => {
  const configs = await Promise.all(
    [DASHBOARD_VERCEL_PATH, LANDING_VERCEL_PATH, MEMO_VERCEL_PATH, SHARED_VERCEL_PATH].map(
      readJson,
    ),
  );
  for (const config of configs) {
    assert.deepEqual(config.git.deploymentEnabled, { dev: false, main: false });
  }
});

test("preview activation restores the artifact and waits for the accepted backend deployment", async () => {
  const workflow = await readWorkflow();
  const preparation = jobSection(workflow, "prepare-preview-url-proxy");
  const deployment = jobSection(workflow, "deploy-preview-url-proxy");
  const backend = jobSection(workflow, "deploy-backend");
  const pr = await readFile(new URL("../workflows/pr.yml", import.meta.url), "utf8");
  assertOrdered(jobSection(pr, "preview-url-proxy"), [
    "Install dependencies",
    "Generate service-free database clients",
    "Validate preview contracts and release graph",
  ]);
  assertOrdered(preparation, [
    "Install dependencies",
    "Generate service-free database clients",
    "Validate preview URL proxy",
  ]);
  assert.match(preparation, /--define "PREVIEW_RELEASE_SHA/u);
  assert.match(preparation, /--dry-run --outdir dist/u);
  assert.doesNotMatch(preparation, /INFISICAL_|CLOUDFLARE_API_TOKEN|PREVIEW_PROXY_SERVICE_SECRET/u);
  assert.match(
    deployment,
    /needs: \[prepare-preview-url-proxy, migrate-monorepo, deploy-backend\]/u,
  );
  assert.match(deployment, /needs\.deploy-backend\.result == 'success'/u);
  assert.match(
    deployment,
    /RAILWAY_DEPLOYMENT_ID: \$\{\{ needs\.deploy-backend\.outputs\.deployment_id \}\}/u,
  );
  assert.match(backend, /deployment_id: \$\{\{ steps\.railway\.outputs\.deployment_id \}\}/u);
  assert.doesNotMatch(deployment, /--dry-run|--define/u);
  assertOrdered(deployment, [
    "Download exact preview Worker artifact",
    "Deploy bundle after backend readiness and verify the edge",
  ]);
  assert.match(deployment, /--path=\/preview-url-proxy/u);
  assert.doesNotMatch(deployment, /SMOKE|preview-release-credentials/u);
  assert.doesNotMatch(deployment, /pnpm.* build/u);
});

const VOICE_GATE =
  "(needs.deploy-voice-service.result == 'success' || needs.deploy-voice-service.result == 'skipped')";

const GIT_ENV = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "ci",
  GIT_AUTHOR_EMAIL: "ci@example.com",
  GIT_COMMITTER_NAME: "ci",
  GIT_COMMITTER_EMAIL: "ci@example.com",
};

const stepScript = (section, name) => {
  const start = section.indexOf(`- name: ${name}\n`);
  assert.notEqual(start, -1, `Missing ${name} step.`);
  const step = section.slice(start);
  const lines = step.slice(step.indexOf("run: |\n") + "run: |\n".length).split("\n");
  const end = lines.findIndex((line) => !line.startsWith(" ".repeat(10)));
  return lines
    .slice(0, end)
    .map((line) => line.slice(10))
    .join("\n");
};

const voiceRepository = async (directory) => {
  const origin = join(directory, "origin");
  const git = (...args) => execute("git", args, { cwd: origin, env: GIT_ENV });
  const commit = async (path, content) => {
    await mkdir(join(origin, path, ".."), { recursive: true });
    await writeFile(join(origin, path), content);
    await git("add", "-A");
    await git("commit", "-m", path);
    return (await git("rev-parse", "HEAD")).stdout.trim();
  };
  await mkdir(origin);
  await git("init", "-b", "main");
  const first = await commit("machine-learning/voice-id/service.py", "first");
  const voice = await commit("machine-learning/voice-id/service.py", "second");
  const other = await commit("README.md", "other");
  const dropped = await commit("machine-learning/voice-id/service.py", "dropped");
  await git("reset", "--hard", other);
  return { origin, first, voice, other, dropped };
};

const detect = async ({ script, cwd, env }) => {
  const output = join(cwd, "github-output");
  await writeFile(output, "");
  await execute("bash", ["-e", "-c", script], {
    cwd,
    env: { ...GIT_ENV, ...env, GITHUB_OUTPUT: output },
  });
  return (await readFile(output, "utf8")).trim();
};

test("the voice service deploys after migration and gates Railway activation only on failure", async () => {
  const workflow = await readWorkflow();
  assert.doesNotMatch(workflow.slice(0, workflow.indexOf("concurrency:")), /machine-learning/u);

  const voice = jobSection(workflow, "deploy-voice-service");
  assert.match(voice, /needs: migrate-monorepo\n/u);
  assert.match(
    voice,
    /if: \|\n\s+always\(\) &&\n\s+needs\.migrate-monorepo\.result == 'success'\n/u,
  );
  assert.match(voice, /sparse-checkout: machine-learning\/voice-id/u);
  assert.match(voice, /uses: astral-sh\/setup-uv@v\d+\.\d+\.\d+\n/u);
  assert.match(voice, /MODAL_TOKEN_ID: \$\{\{ secrets\.MODAL_TOKEN_ID \}\}/u);
  assert.match(voice, /MODAL_TOKEN_SECRET: \$\{\{ secrets\.MODAL_TOKEN_SECRET \}\}/u);
  assert.match(
    voice,
    /VOICE_ENVIRONMENT: \$\{\{ github\.ref_name == 'main' && 'prod' \|\| 'staging' \}\}/u,
  );
  assert.match(
    voice,
    /run: uv run --frozen --no-dev modal deploy --env "\$VOICE_ENVIRONMENT" -m voice_id\.service/u,
  );
  assert.equal(voice.match(/if: steps\.changes\.outputs\.changed == 'true'\n/gu)?.length, 3);
  assertOrdered(voice, [
    "Detect voice service changes",
    "Install uv",
    "Install voice service deploy dependencies",
    "Deploy voice service to Modal",
  ]);

  for (const jobId of ["deploy-backend", "deploy-worker"]) {
    const activation = jobSection(workflow, jobId);
    assert.match(activation, /needs: \[prepare-\w+, migrate-monorepo, deploy-voice-service\]/u);
    assert.ok(
      activation.includes(`needs.migrate-monorepo.result == 'success' &&\n      ${VOICE_GATE}\n`),
    );
  }
  assert.equal(workflow.split(VOICE_GATE).length - 1, 2);
});

test("push detection deploys on any change, unknown history or a dropped before commit", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "voice-push-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const { origin, first, voice, other, dropped } = await voiceRepository(directory);
  const work = join(directory, "work");
  await execute("git", ["clone", "--depth", "1", `file://${origin}`, work], { env: GIT_ENV });
  const script = stepScript(
    jobSection(await readWorkflow(), "deploy-voice-service"),
    "Detect voice service changes 🔍",
  );

  for (const [before, expected] of [
    [voice, "changed=false"],
    [first, "changed=true"],
    ["0000000000000000000000000000000000000000", "changed=true"],
    ["", "changed=true"],
    [dropped, "changed=true"],
    ["1111111111111111111111111111111111111111", "changed=true"],
  ]) {
    const result = await detect({
      script,
      cwd: work,
      env: { BEFORE_SHA: before, HEAD_SHA: other },
    });
    assert.equal(result, expected, `before ${before || "(empty)"}`);
  }
});

test("pull requests check the voice service only when the merge base diff touches it", async (t) => {
  const pr = await readFile(PR_WORKFLOW_PATH, "utf8");
  const job = jobSection(pr, "voice-service");
  assert.match(job, /name: Voice service 🎙️/u);
  assert.match(job, /if: \$\{\{ needs\.optimize_ci\.outputs\.skip == 'false' \}\}/u);
  assert.doesNotMatch(job, /plan-unit-tests|pull_request\.draft|infisical/u);
  assert.match(job, /fetch-depth: 0\n\s+sparse-checkout: machine-learning\/voice-id/u);
  assertOrdered(job, [
    "run: uv sync --frozen\n",
    "uv run --frozen ruff check",
    "uv run --frozen pytest",
  ]);

  const directory = await mkdtemp(join(tmpdir(), "voice-pr-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const { origin, first, voice, other } = await voiceRepository(directory);
  const work = join(directory, "work");
  await execute("git", ["clone", `file://${origin}`, work], { env: GIT_ENV });
  const script = stepScript(job, "Detect voice service changes 🔍");

  for (const [base, head, expected] of [
    [first, voice, "changed=true"],
    [voice, other, "changed=false"],
    ["1111111111111111111111111111111111111111", other, "changed=true"],
  ]) {
    const result = await detect({ script, cwd: work, env: { BASE_SHA: base, HEAD_SHA: head } });
    assert.equal(result, expected, `${base}...${head}`);
  }
});

test("Dependabot retains preview and RSVP validation when planning fails", async () => {
  const workflow = await readFile(new URL("../workflows/pr.yml", import.meta.url), "utf8");
  for (const [job, flag] of [
    ["preview-url-proxy", "preview"],
    ["rsvp-mail-worker", "rsvp"],
  ]) {
    const section = jobSection(workflow, job);
    assert.ok(
      section.includes(
        `if: \${{ !cancelled() && needs.optimize_ci.outputs.skip == 'false' && (github.actor == 'dependabot[bot]' || (needs.plan-unit-tests.result == 'success' && fromJSON(needs.plan-unit-tests.outputs.jobs).${flag})) }}`,
      ),
    );
  }
});
