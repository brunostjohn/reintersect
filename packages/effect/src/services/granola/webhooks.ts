import type { GranolaRequests } from "#services/granola/request";
import type { GranolaWebhookScope } from "#services/granola/schema";
import { HttpClientRequest } from "@effect/platform";
import { Array, Effect, type Redacted } from "effect";
import { granolaStatusFailure, granolaUrl } from "#services/granola/request";
import { GranolaWebhookEndpointCreatedSchema } from "#services/granola/schema";

const DELETED_STATUSES = [200, 204, 404];

export interface CreateGranolaWebhookEndpointOptions {
  readonly apiKey: Redacted.Redacted<string>;
  readonly events?: ReadonlyArray<string>;
  readonly folderIds?: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<GranolaWebhookScope>;
  readonly url: string;
}

export interface GranolaWebhookEndpointIdOptions {
  readonly apiKey: Redacted.Redacted<string>;
  readonly webhookEndpointId: string;
}

export const granolaWebhooks = ({ execute, json }: GranolaRequests) => {
  const createWebhookEndpoint = Effect.fn("granola.client.createWebhookEndpoint")(
    ({ apiKey, events, folderIds, scopes, url }: CreateGranolaWebhookEndpointOptions) =>
      json(
        GranolaWebhookEndpointCreatedSchema,
        201,
      )({
        apiKey,
        endpoint: "POST /v1/webhook-endpoints",
        request: HttpClientRequest.post(granolaUrl("/webhook-endpoints")).pipe(
          HttpClientRequest.bodyUnsafeJson({
            url,
            scopes,
            ...(events === undefined ? {} : { events }),
            ...(folderIds === undefined ? {} : { folder_ids: folderIds }),
          }),
        ),
      }),
  );

  const deleteWebhookEndpoint = Effect.fn("granola.client.deleteWebhookEndpoint")(function* ({
    apiKey,
    webhookEndpointId,
  }: GranolaWebhookEndpointIdOptions) {
    const endpoint = "DELETE /v1/webhook-endpoints/{webhook_endpoint_id}";
    const response = yield* execute({
      apiKey,
      endpoint,
      request: HttpClientRequest.del(granolaUrl(`/webhook-endpoints/${webhookEndpointId}`)),
    });

    if (!Array.contains(DELETED_STATUSES, response.status)) {
      return yield* granolaStatusFailure(endpoint, response.status);
    }
  });

  return { createWebhookEndpoint, deleteWebhookEndpoint } as const;
};
