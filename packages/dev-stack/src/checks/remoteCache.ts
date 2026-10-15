import { join } from "node:path";
import { FileSystem, HttpClient, HttpClientRequest } from "@effect/platform";
import { Effect, Option, Schema } from "effect";

const TurboConfig = Schema.parseJson(
  Schema.Struct({
    remoteCache: Schema.Struct({ apiUrl: Schema.String, teamId: Schema.String }),
  }),
);

const TurboCredentials = Schema.parseJson(Schema.Struct({ token: Schema.String }));

export interface RemoteCache {
  readonly apiUrl: string;
  readonly teamId: string;
  readonly token: string;
}

export const readRemoteCache = Effect.fn("checks.readRemoteCache")(function* (cwd: string) {
  const fs = yield* FileSystem.FileSystem;

  const { remoteCache } = yield* fs
    .readFileString(join(cwd, "turbo.json"))
    .pipe(Effect.flatMap(Schema.decodeUnknown(TurboConfig)));
  const { token } = yield* fs
    .readFileString(join(cwd, ".turbo/config.json"))
    .pipe(Effect.flatMap(Schema.decodeUnknown(TurboCredentials)));
  return { ...remoteCache, token } satisfies RemoteCache;
});

interface HasArtifactOptions {
  readonly cache: RemoteCache;
  readonly hash: string;
}

export const hasRemoteArtifact = Effect.fn("checks.hasRemoteArtifact")(function* (
  options: HasArtifactOptions,
) {
  const client = (yield* HttpClient.HttpClient).pipe(HttpClient.withTracerDisabledWhen(() => true));

  const authorization = { Authorization: `Bearer ${options.cache.token}` };
  const artifactUrl = `${options.cache.apiUrl}/v8/artifacts/${options.hash}`;
  const preflight = yield* client.execute(
    HttpClientRequest.make("OPTIONS")(artifactUrl).pipe(
      HttpClientRequest.setUrlParams({ teamId: options.cache.teamId }),
      HttpClientRequest.setHeaders({
        ...authorization,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "Authorization",
      }),
    ),
  );
  const artifact = yield* Option.match(Option.fromNullable(preflight.headers.location), {
    onNone: () =>
      client.execute(
        HttpClientRequest.get(artifactUrl).pipe(
          HttpClientRequest.setUrlParams({ teamId: options.cache.teamId }),
          HttpClientRequest.setHeaders({ ...authorization, Range: "bytes=0-0" }),
        ),
      ),
    onSome: (location) =>
      client.execute(
        HttpClientRequest.get(location).pipe(HttpClientRequest.setHeader("Range", "bytes=0-0")),
      ),
  });
  return artifact.status === 200 || artifact.status === 206;
});
