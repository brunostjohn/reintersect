import { FetchHttpClient, HttpClient } from "@effect/platform";
import { Effect } from "effect";

interface RecapOpenUrlOptions {
  readonly backendUrl: string;
  readonly token: string;
}

export const recapOpenUrl = ({ backendUrl, token }: RecapOpenUrlOptions) =>
  `${backendUrl.replace(/\/+$/u, "")}/call-recap/${encodeURIComponent(token)}/open`;

export const recordRecapOpen = (openUrl: string) =>
  Effect.runFork(
    Effect.flatMap(HttpClient.HttpClient, (client) =>
      HttpClient.withTracerPropagation(client, false).post(openUrl),
    ).pipe(
      Effect.ignore,
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.RequestInit, { keepalive: true }),
    ),
  );
