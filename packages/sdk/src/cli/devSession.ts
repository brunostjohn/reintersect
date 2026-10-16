import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { CliClient, CliConnection } from "./client";
import type { DevStateStore } from "./devState";
import { Effect, Option, pipe, type Redacted } from "effect";
import { manifestInvalidFailure, toRequestFailure, withRequestFailures } from "./client";
import { CliUnexpectedResponseError } from "./errors";

export interface DevSession {
  readonly appId: string;
  readonly slug: string;
  readonly clientId: string;
  readonly devInstallId: string;
  readonly manifestHash: string;
  readonly signingSecret: Redacted.Redacted<string>;
  readonly playgroundUrl: string;
  readonly created: boolean;
}

export interface SyncDevAppOptions {
  readonly client: CliClient;
  readonly connection: CliConnection;
  readonly manifest: ReintersectAppManifest;
  readonly state: DevStateStore;
}

const requestSync = (options: SyncDevAppOptions, reveal: boolean) =>
  options.client.devApps
    .sync({
      payload: { manifest: options.manifest },
      urlParams: reveal ? { reveal: "signing-secret" } : {},
    })
    .pipe(
      Effect.catchTag("ReintersectAppManifestInvalidError", manifestInvalidFailure),
      withRequestFailures(options.connection),
      toRequestFailure,
      Effect.tap((synced) =>
        Option.match(Option.fromNullable(synced.signingSecret), {
          onNone: () => Effect.void,
          onSome: (signingSecret) =>
            options.state.write({
              baseUrl: options.connection.baseUrl,
              appId: synced.appId,
              signingSecret,
            }),
        }),
      ),
    );

export const ensureDevApp = Effect.fn("cli.dev.ensure")(function* (options: SyncDevAppOptions) {
  const cached = yield* options.state.read(options.connection.baseUrl);

  const synced = yield* requestSync(options, Option.isNone(cached));
  const signingSecret = pipe(
    Option.fromNullable(synced.signingSecret),
    Option.orElse(() =>
      pipe(
        cached,
        Option.filter((stored) => stored.appId === synced.appId),
        Option.map((stored) => stored.signingSecret),
      ),
    ),
  );

  return { synced, signingSecret };
});

export const syncDevApp = Effect.fn("cli.dev.sync")(function* (options: SyncDevAppOptions) {
  const first = yield* ensureDevApp(options);

  const { synced, signingSecret } = yield* Option.match(first.signingSecret, {
    onSome: () => Effect.succeed(first),
    onNone: () =>
      requestSync(options, true).pipe(
        Effect.map((revealed) => ({
          synced: revealed,
          signingSecret: Option.fromNullable(revealed.signingSecret),
        })),
      ),
  });
  const secret = yield* Option.match(signingSecret, {
    onNone: () => Effect.fail(new CliUnexpectedResponseError({})),
    onSome: Effect.succeed,
  });

  return {
    appId: synced.appId,
    slug: synced.slug,
    clientId: synced.clientId,
    devInstallId: synced.devInstallId,
    manifestHash: synced.version.manifestHash,
    signingSecret: secret,
    playgroundUrl: synced.playgroundUrl,
    created: synced.created,
  } satisfies DevSession;
});
