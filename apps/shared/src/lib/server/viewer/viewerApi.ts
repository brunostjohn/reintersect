import { HttpApiClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { Api } from "@reintersect/backend/client";
import { Duration, Effect } from "effect";
import { sharedBackendUrl } from "$lib/server/deployment";

export const VIEWER_REQUEST_TIMEOUT = Duration.millis(1500);

export const shareViewerClient = Effect.fn("shared.viewer.client")(function* (
  sessionCookie: string,
) {
  const client = yield* HttpClient.HttpClient;

  const baseUrl = yield* Effect.orDie(sharedBackendUrl);
  const httpClient = HttpClient.mapRequest(
    client,
    HttpClientRequest.setHeader("cookie", sessionCookie),
  );

  return yield* HttpApiClient.group(Api, { group: "ShareViewer", baseUrl, httpClient });
});
