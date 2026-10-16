import type { PublishRequestView } from "./types";
import { Effect } from "effect";
import { AppPublishRequestsRPCClient } from "$lib/effect";

export const publishRequestQueryKey = (orgId: string, requestId: string) => [
  "agentAppPublishRequest",
  orgId,
  requestId,
];

export const loadPublishRequest = (requestId: string) =>
  Effect.gen(function* () {
    const client = yield* AppPublishRequestsRPCClient;

    return yield* client.GetAppPublishRequest({ requestId }).pipe(
      Effect.map(
        ({ status, canDecide, app, decision }): PublishRequestView => ({
          _tag: "ready",
          request: {
            status,
            canDecide,
            iconAssetId: app.iconAssetId,
            decidedBy: decision?.by.name ?? null,
          },
        }),
      ),
      Effect.catchTags({
        AppPublishRequestNotFoundError: () =>
          Effect.succeed<PublishRequestView>({ _tag: "hidden" }),
        AppsDisabledError: () => Effect.succeed<PublishRequestView>({ _tag: "hidden" }),
      }),
    );
  }).pipe(Effect.provide(AppPublishRequestsRPCClient.Default));
