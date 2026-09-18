import type { StackLease, StackRuntime } from "#types";
import { randomBytes } from "node:crypto";
import { FileSystem } from "@effect/platform";
import { Effect } from "effect";
import { createStackEnvironment } from "#environment";
import { previewPort, previewRoot } from "#identity";

export const preparePreviewRuntime = Effect.fn("devStack.preparePreviewRuntime")(function* (
  runtime: StackRuntime,
  lease: StackLease,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  const secret = yield* Effect.sync(() => randomBytes(32).toString("hex"));
  const directory = `${runtime.cwd}/apps/preview-url-proxy/.stack`;
  const environment = {
    ...createStackEnvironment(lease, runtime.environment),
    STACK_PREVIEW_PROXY_SERVICE_SECRET: secret,
  };
  const configuration = {
    name: "preview-url-proxy-local",
    main: "../src/entrypoint.ts",
    compatibility_date: "2025-09-24",
    workers_dev: false,
    dev: { ip: "127.0.0.1", port: previewPort(lease.ports.dev), local_protocol: "http" },
    vars: {
      PREVIEW_PROXY_AUTH_COOKIE_PREFIX: environment.PREVIEW_PROXY_AUTH_COOKIE_PREFIX,
      PREVIEW_PROXY_BACKEND_URL: environment.PREVIEW_PROXY_BACKEND_URL,
      PREVIEW_PROXY_ROOT: previewRoot(lease),
      PREVIEW_PROXY_DASHBOARD_URL: lease.urls.dashboard,
      PREVIEW_PROXY_PUBLIC_PORT: environment.PREVIEW_PROXY_PUBLIC_PORT,
    },
    define: { PREVIEW_RELEASE_SHA: JSON.stringify(lease.source?.head ?? "local") },
  };

  yield* fileSystem.makeDirectory(directory, { recursive: true });
  yield* fileSystem.writeFileString(`${directory}/wrangler.json`, JSON.stringify(configuration));
  yield* fileSystem.writeFileString(
    `${directory}/.dev.vars`,
    `PREVIEW_PROXY_SERVICE_SECRET=${secret}\n`,
    {
      mode: 0o600,
    },
  );
  yield* Effect.addFinalizer(() =>
    fileSystem.remove(`${directory}/.dev.vars`, { force: true }).pipe(Effect.orDie),
  );

  return environment;
});
