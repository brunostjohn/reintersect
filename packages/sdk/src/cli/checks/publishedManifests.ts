import type { PublishedManifestRequest } from "./escalation";
import { HttpClient } from "@effect/platform";
import { Effect, Layer, Option, Record } from "effect";
import { makeCliClient, withRequestFailures } from "#cli/client";
import { CliPublishedManifestUnavailableError, PublishedManifests } from "./escalation";

type UnavailableReason = CliPublishedManifestUnavailableError["reason"];

const REASONS: Readonly<Record<string, UnavailableReason>> = {
  ReintersectAppNotFoundError: "appNotFound",
  CliSessionRejectedError: "signedOut",
};

const latestProduction = Effect.fn("cli.check.publishedManifest")(function* ({
  appId,
  connection,
}: PublishedManifestRequest) {
  const client = yield* makeCliClient(connection);

  return yield* client.manifests.get({ path: { appId }, urlParams: { target: "production" } }).pipe(
    Effect.map(({ manifest }) => Option.some(manifest)),
    Effect.catchTag("ReintersectAppVersionNotFoundError", () => Effect.succeedNone),
    withRequestFailures(connection),
    Effect.mapError(
      (error) =>
        new CliPublishedManifestUnavailableError({
          reason: Option.getOrElse(Record.get(REASONS, error._tag), () => "unreachable" as const),
        }),
    ),
  );
});

export const PublishedManifestsLive = Layer.effect(
  PublishedManifests,
  Effect.map(HttpClient.HttpClient, (http) => ({
    latest: (request: PublishedManifestRequest) =>
      latestProduction(request).pipe(Effect.provideService(HttpClient.HttpClient, http)),
  })),
);
