import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { DevPanel } from "#cli/ui/types";
import type { BundleOutcome } from "./bundler";
import type { DevSession } from "./devSession";
import { Array, Effect, Match, Option, Ref, Stream, SubscriptionRef } from "effect";
import { CliOutput } from "#cli/ui/output";
import {
  DEFAULT_EXPORT_HINT,
  inspectBundlePath,
  loadInspectedApp,
  usesDefaultExport,
} from "./appModule";
import { connectionOf, resolveCliAuth, runtimeRootFor } from "./auth";
import { Bundler } from "./bundler";
import { makeCliClient, withRequestFailures } from "./client";
import { DEV_VARS_FILE } from "./constants";
import { makeDevRuntime } from "./devRuntime";
import { syncDevApp } from "./devSession";
import { makeDevStateStore } from "./devState";
import { inspectEntry } from "./entries";
import { CliSessionRejectedError } from "./errors";
import { readDevVars, resolveProject } from "./project";
import { runRelay } from "./relay";
import { RelaySockets } from "./relaySocket";
import { describeCliFailure, isFatalCliFailure } from "./report";

export interface DevOptions {
  readonly entry: Option.Option<string>;
  readonly port: Option.Option<number>;
}

const missingDevVars = (
  manifest: ReintersectAppManifest,
  devVars: Readonly<Record<string, string>>,
) =>
  Array.filterMap(manifest.env, ({ key, required }) =>
    required && devVars[key] === undefined ? Option.some(key) : Option.none(),
  );

const isSessionRejected = (error: unknown): error is CliSessionRejectedError =>
  error instanceof CliSessionRejectedError;

const firstSyncNotices = (
  panel: DevPanel,
  manifest: ReintersectAppManifest,
  devVars: Readonly<Record<string, string>>,
) => {
  const missing = missingDevVars(manifest, devVars);

  return Effect.when(
    panel.notice(
      `Add ${missing.join(", ")} to ${DEV_VARS_FILE} so your app can read ${missing.length === 1 ? "it" : "them"} locally.`,
      "warning",
    ),
    () => missing.length > 0,
  );
};

export const dev = Effect.fn("cli.dev")(function* (options: DevOptions) {
  const bundler = yield* Bundler;
  const sockets = yield* RelaySockets;
  const output = yield* CliOutput;

  yield* sockets.ensureSupported;

  const project = yield* resolveProject(options.entry);
  const auth = yield* resolveCliAuth;
  const connection = connectionOf(auth);
  const client = yield* makeCliClient(connection);
  const devVars = yield* readDevVars(project.root);
  const inspectFile = yield* inspectBundlePath(project.devDirectory);
  const state = yield* makeDevStateStore(project);
  const runtimeRoot = yield* runtimeRootFor(auth.baseUrl);
  const panel = yield* output.dev;
  const runtime = yield* makeDevRuntime({
    project,
    devVars,
    port: Option.getOrElse(options.port, () => 0),
    baseUrl: auth.baseUrl,
    onServer: panel.localServer,
    onNotice: (text) => panel.notice(text, "info"),
  });
  const session = yield* SubscriptionRef.make(Option.none<DevSession>());
  const manifest = yield* Ref.make(Option.none<ReintersectAppManifest>());

  const sync = (current: ReintersectAppManifest) =>
    syncDevApp({ client, connection, manifest: current, state });
  const applyBuild = Effect.gen(function* () {
    const app = yield* loadInspectedApp(project, inspectFile);
    const previous = yield* SubscriptionRef.get(session);
    const first = Option.isNone(previous);

    yield* Effect.when(
      panel.notice(DEFAULT_EXPORT_HINT, "info"),
      () => first && usesDefaultExport(app),
    );
    yield* Ref.set(manifest, Option.some(app.manifest));

    const synced = yield* sync(app.manifest);

    yield* runtime.apply(app, synced);
    yield* SubscriptionRef.set(session, Option.some(synced));
    yield* panel.synced(
      {
        name: app.manifest.name,
        slug: synced.slug,
        created: synced.created,
        playgroundUrl: synced.playgroundUrl,
      },
      first,
    );
    yield* Effect.when(firstSyncNotices(panel, app.manifest, devVars), () => first);
  });
  const onBuild = (outcome: BundleOutcome) =>
    Match.value(outcome).pipe(
      Match.tagsExhaustive({
        Started: () => panel.building,
        Failed: ({ messages }) => panel.buildFailed(messages),
        Built: () =>
          applyBuild.pipe(
            Effect.catchIf(
              (error) => !isFatalCliFailure(error),
              (error) => panel.notice(describeCliFailure(error), "error"),
            ),
          ),
      }),
    );
  const currentTarget = session.changes.pipe(
    Stream.filterMap((current) => current),
    Stream.runHead,
    Effect.flatMap(Effect.orDie),
    Effect.map(({ devInstallId, manifestHash }) => ({ devInstallId, manifestHash })),
  );
  const resync = Ref.get(manifest).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.void,
        onSome: (current) =>
          sync(current).pipe(
            Effect.flatMap((synced) => SubscriptionRef.set(session, Option.some(synced))),
          ),
      }),
    ),
    Effect.catchAll((error) => panel.notice(describeCliFailure(error), "error")),
  );
  const checkSession = client.cli.session().pipe(
    withRequestFailures(connection),
    Effect.match({
      onFailure: (error) => Option.liftPredicate(error, isSessionRejected),
      onSuccess: () => Option.none<CliSessionRejectedError>(),
    }),
    Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: Effect.fail })),
  );

  yield* Effect.all(
    [
      bundler
        .watch({
          entrySource: inspectEntry(project.entry, runtimeRoot),
          resolveDir: project.root,
          outfile: inspectFile,
          target: "node",
          minify: false,
        })
        .pipe(Stream.runForEach(onBuild)),
      currentTarget.pipe(
        Effect.zipRight(
          runRelay({
            connection: { baseUrl: auth.baseUrl, apiKey: auth.apiKey },
            target: currentTarget,
            resync,
            checkSession,
            replay: runtime.replay,
            onReady: panel.relay("connected"),
            onReconnecting: panel.relay("reconnecting"),
            onDelivery: panel.delivery,
          }),
        ),
      ),
    ],
    { concurrency: "unbounded", discard: true },
  );
}, Effect.scoped);
