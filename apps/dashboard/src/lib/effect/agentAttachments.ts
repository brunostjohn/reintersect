import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { Effect, Layer, Schema } from "effect";
import { API_URL } from "$lib/constants";
import { productHeaders } from "$lib/product";

const AttachmentSchema = Schema.Struct({
  id: Schema.String,
  userMessageId: Schema.String,
  fileName: Schema.String,
  mimeType: Schema.String,
  fileSize: Schema.Number,
  source: Schema.Literal("picker", "drop", "clipboard", "long_text", "screenshot", "agent"),
  status: Schema.Literal("pending", "uploaded", "finalized"),
});

const DownloadSchema = Schema.Struct({
  url: Schema.String,
  fileName: Schema.String,
  mimeType: Schema.String,
});

export type AgentAttachment = typeof AttachmentSchema.Type;
export type AgentAttachmentSource = Exclude<AgentAttachment["source"], "agent">;

interface ReservePayload {
  readonly conversationId: string;
  readonly userMessageId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
  readonly source: AgentAttachmentSource;
}

interface FinalizePayload {
  readonly conversationId: string;
  readonly userMessageId: string;
  readonly attachmentIds: readonly string[];
}

const FetchLayer = FetchHttpClient.layer.pipe(
  Layer.provide(
    Layer.succeed(FetchHttpClient.RequestInit, {
      credentials: "include",
      headers: productHeaders(),
    }),
  ),
);

const requestJson = <A, I, R>(
  client: HttpClient.HttpClient,
  request: HttpClientRequest.HttpClientRequest,
  schema: Schema.Schema<A, I, R>,
) =>
  client
    .execute(request)
    .pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
    );

const post = (path: string, body?: unknown) =>
  body === undefined
    ? Effect.succeed(HttpClientRequest.post(`${API_URL}${path}`))
    : HttpClientRequest.post(`${API_URL}${path}`).pipe(HttpClientRequest.bodyJson(body));

export class AgentAttachmentClient extends Effect.Service<AgentAttachmentClient>()(
  "@reintersect/dashboard/lib/effect/AgentAttachmentClient",
  {
    dependencies: [FetchLayer],
    effect: Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;

      return {
        reserve: Effect.fn("agentAttachmentClient.reserve")(function* (payload: ReservePayload) {
          const request = yield* post("/agent-attachments/reserve", payload);
          return yield* requestJson(
            client,
            request,
            Schema.Struct({ attachment: AttachmentSchema, uploadUrl: Schema.String }),
          );
        }),
        complete: Effect.fn("agentAttachmentClient.complete")(function* (id: string, etag: string) {
          const request = yield* post(`/agent-attachments/${id}/complete`, { etag });
          return yield* requestJson(client, request, AttachmentSchema);
        }),
        finalize: Effect.fn("agentAttachmentClient.finalize")(function* (payload: FinalizePayload) {
          const request = yield* post("/agent-attachments/finalize", payload);
          return yield* requestJson(client, request, Schema.Array(AttachmentSchema));
        }),
        cancel: Effect.fn("agentAttachmentClient.cancel")(function* (id: string) {
          const request = yield* post(`/agent-attachments/${id}/cancel`);
          yield* client.execute(request).pipe(Effect.flatMap(HttpClientResponse.filterStatusOk));
        }),
        restore: Effect.fn("agentAttachmentClient.restore")(function* (conversationId: string) {
          const request = HttpClientRequest.get(
            `${API_URL}/agent-attachments/drafts/${conversationId}`,
          );
          return yield* requestJson(client, request, Schema.Array(AttachmentSchema));
        }),
        download: Effect.fn("agentAttachmentClient.download")(function* (
          id: string,
          variant?: "jpeg",
        ) {
          const request = yield* post(`/agent-attachments/${id}/download`);
          return yield* requestJson(
            client,
            variant === undefined
              ? request
              : HttpClientRequest.setUrlParam(request, "variant", variant),
            DownloadSchema,
          );
        }),
      };
    }),
  },
) {}
