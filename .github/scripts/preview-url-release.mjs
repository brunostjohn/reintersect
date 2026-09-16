import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { FetchHttpClient } from "@effect/platform";
import { Effect, Redacted, Schedule, Schema } from "effect";
import { waitForRailwayDeployment } from "./railway-deploy.mjs";

export class PreviewReleaseError extends Schema.TaggedError("PreviewReleaseError")(
  "PreviewReleaseError",
  { message: Schema.String },
) {}

export const releaseFailure = (message) => Effect.fail(new PreviewReleaseError({ message }));

export const runWrangler = ({ args, env = process.env, input }) =>
  Effect.async((resume) => {
    const child = execFile(
      "pnpm",
      ["--filter", "@reintersect/preview-url-proxy", "exec", "wrangler", ...args],
      {
        env: { ...env, CI: "true", WRANGLER_SEND_METRICS: "false" },
        maxBuffer: 8 * 1024 * 1024,
      },
      (error, stdout) =>
        resume(
          error === null
            ? Effect.succeed(stdout)
            : releaseFailure(
                "Wrangler command failed. No provider output was logged to protect credentials.",
              ),
        ),
    );
    child.stdin?.end(input);
    return Effect.sync(() => child.kill());
  });

class PreviewReadinessPending extends Schema.TaggedError("PreviewReadinessPending")(
  "PreviewReadinessPending",
  {},
) {}

const READY = Schema.Struct({ releaseSha: Schema.String, contractVersion: Schema.Literal(1) });

const networkRequest = (fetcher, url, options = {}) =>
  Effect.tryPromise({
    try: (signal) => fetcher(url, { ...options, signal, redirect: "manual" }),
    catch: () => new PreviewReadinessPending(),
  }).pipe(
    Effect.timeoutFail({ duration: "10 seconds", onTimeout: () => new PreviewReadinessPending() }),
  );

const jsonBody = (response, schema) =>
  Effect.tryPromise({
    try: () => response.json(),
    catch: () => new PreviewReleaseError({ message: "Preview readiness returned invalid JSON." }),
  }).pipe(
    Effect.flatMap((body) => Schema.decodeUnknown(schema)(body)),
    Effect.catchTag("ParseError", () => releaseFailure("Preview readiness contract mismatch.")),
    Effect.timeoutFail({ duration: "10 seconds", onTimeout: () => new PreviewReadinessPending() }),
  );

const readinessSchedule = Schedule.spaced("5 seconds").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(60)),
);

export const waitPreviewReady = Effect.fn("preview.waitReady")(function* ({
  url,
  releaseSha,
  serviceSecret,
  fetcher = fetch,
}) {
  const probe = Effect.gen(function* () {
    const response = yield* networkRequest(fetcher, url, {
      headers: serviceSecret === undefined ? {} : { authorization: `Bearer ${serviceSecret}` },
    });
    if ([401, 403, 404].includes(response.status))
      return yield* releaseFailure("Preview readiness endpoint rejected this deployment.");
    if (response.status !== 200) return yield* new PreviewReadinessPending();
    const body = yield* jsonBody(response, READY);
    if (body.releaseSha !== releaseSha) return yield* new PreviewReadinessPending();
  });
  yield* probe.pipe(
    Effect.retry({
      while: (error) => error._tag === "PreviewReadinessPending",
      schedule: readinessSchedule,
    }),
    Effect.catchTag("PreviewReadinessPending", () =>
      releaseFailure("Preview readiness did not reach the exact release SHA."),
    ),
  );
});

const NOT_FOUND = Schema.Struct({ error: Schema.Literal("not_found") });
const EDGE_FAILURE =
  "Preview edge did not return the backend not-found result for an unregistered hostname.";

export const verifyPreviewEdge = Effect.fn("preview.verifyEdge")(function* ({
  root,
  fetcher = fetch,
}) {
  const url = new URL(`https://smoke.${root}/`);
  const response = yield* networkRequest(fetcher, url, {
    headers: { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" },
  }).pipe(
    Effect.catchTag("PreviewReadinessPending", () =>
      releaseFailure("Preview edge is unreachable."),
    ),
  );
  if (response.status !== 404) return yield* releaseFailure(EDGE_FAILURE);
  yield* Effect.tryPromise({
    try: () => response.json(),
    catch: () => new PreviewReleaseError({ message: EDGE_FAILURE }),
  }).pipe(
    Effect.flatMap((body) => Schema.decodeUnknown(NOT_FOUND)(body)),
    Effect.catchTag("ParseError", () => releaseFailure(EDGE_FAILURE)),
  );
});

const required = (env, name) =>
  env[name]?.trim() ? Effect.succeed(env[name]) : releaseFailure(`${name} is required.`);

export const deployPreviewArtifact = Effect.fn("preview.deployArtifact")(function* ({
  environment,
  releaseSha,
  bundle = "dist/entrypoint.js",
  env = process.env,
  run = runWrangler,
  railway = waitForRailwayDeployment,
  readiness = waitPreviewReady,
  edge = verifyPreviewEdge,
}) {
  yield* Schema.decodeUnknown(
    Schema.Struct({
      environment: Schema.Literal("staging", "production"),
      releaseSha: Schema.String.pipe(Schema.pattern(/^[a-f0-9]{40}$/u)),
    }),
  )({ environment, releaseSha }).pipe(
    Effect.catchTag("ParseError", () =>
      releaseFailure("PREVIEW_ENVIRONMENT or RELEASE_SHA is invalid."),
    ),
  );
  const source = yield* Effect.tryPromise({
    try: () => readFile("apps/preview-url-proxy/wrangler.jsonc", "utf8"),
    catch: () => new PreviewReleaseError({ message: "Invalid Worker configuration." }),
  });
  const { root, backendUrl } = yield* Effect.try({
    try: () => {
      const { vars } = JSON.parse(source).env[environment];
      return { root: vars.PREVIEW_PROXY_ROOT, backendUrl: vars.PREVIEW_PROXY_BACKEND_URL };
    },
    catch: () => new PreviewReleaseError({ message: "Invalid Worker configuration." }),
  });

  yield* required(env, "CLOUDFLARE_API_TOKEN");
  yield* required(env, "CLOUDFLARE_ACCOUNT_ID");
  const serviceSecret = yield* required(env, "PREVIEW_PROXY_SERVICE_SECRET");
  const deploymentId = yield* required(env, "RAILWAY_DEPLOYMENT_ID");
  const projectToken = Redacted.make(yield* required(env, "RAILWAY_PROJECT_TOKEN"));

  yield* railway({ deploymentId, projectToken });
  yield* readiness({
    url: new URL("/internal/previews/ready", backendUrl),
    releaseSha,
    serviceSecret,
  });
  yield* run({
    args: ["secret", "bulk", "--env", environment],
    env,
    input: JSON.stringify({ PREVIEW_PROXY_SERVICE_SECRET: serviceSecret }),
  });
  yield* run({ args: ["deploy", bundle, "--no-bundle", "--env", environment], env });
  yield* readiness({
    url: `https://health.${root}/__reintersect/preview-health`,
    releaseSha,
  });
  yield* edge({ root });

  return { root, backendUrl };
});

const runPreviewDeployment = Effect.fn("preview.runDeployment")(function* (env = process.env) {
  const environment = yield* required(env, "PREVIEW_ENVIRONMENT");
  const releaseSha = yield* required(env, "RELEASE_SHA");

  return yield* deployPreviewArtifact({ environment, releaseSha, env });
});

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await runPreviewDeployment().pipe(
    Effect.provide(FetchHttpClient.layer),
    Effect.catchTag("PreviewReleaseError", (error) =>
      Effect.sync(() => {
        process.stderr.write(`Preview release failed: ${error.message}\n`);
        process.exitCode = 1;
      }),
    ),
    Effect.catchAllCause(() =>
      Effect.sync(() => {
        process.stderr.write(
          "Preview release failed. Check the artifact, target readiness, and credentials. No secret values or provider response bodies are logged.\n",
        );
        process.exitCode = 1;
      }),
    ),
    Effect.runPromise,
  );
}
