import type { ViewerEndpoint, ViewerLink, ViewOpened } from "./types";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { Effect } from "effect";
import { viewerUrl } from "./viewerRequest";

interface ViewerOpenedTarget extends ViewerEndpoint {
  readonly link: ViewerLink;
}

export type RecordViewerOpenOptions = ViewerOpenedTarget & ViewOpened;

export const recordViewerOpen = ({ backendUrl, fetch, link, ...view }: RecordViewerOpenOptions) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    yield* HttpClient.filterStatusOk(HttpClient.withTracerDisabledWhen(client, () => true)).execute(
      HttpClientRequest.post(viewerUrl({ backendUrl, ...link, path: ["opened"] })).pipe(
        HttpClientRequest.bodyUnsafeJson(view),
      ),
    );
  }).pipe(
    Effect.catchTags({
      RequestError: ({ reason }) =>
        Effect.logDebug("Connect viewer open was not recorded").pipe(
          Effect.annotateLogs({ reason }),
        ),
      ResponseError: ({ response }) =>
        Effect.logDebug("Connect viewer open was not recorded").pipe(
          Effect.annotateLogs({ status: response.status }),
        ),
    }),
    Effect.provide(FetchHttpClient.layer),
    Effect.provideService(FetchHttpClient.Fetch, fetch),
    Effect.runPromise,
  );
