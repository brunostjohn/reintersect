import type { HttpClientResponse } from "@effect/platform";
import type { StagedUploadBody } from "./stagedTransfer";
import type {
  StagedApiShape,
  StagedDropRequest,
  StagedMarkFailedRequest,
  StagedPublishRequest,
  StagedRequestError,
  StagedUploadRequest,
} from "./types";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { PRODUCT_HEADER } from "@reintersect/effect/product";
import { Context, Effect, Layer, Option, Ref, Runtime, Schema } from "effect";
import { sanitizeFileName } from "$lib/sanitizeFileName";
import { appendFormFile } from "$lib/uploadBody";
import { countedBody, percentSent, requestStreamsSupported } from "./stagedTransfer";

const GONE_STATUSES: ReadonlySet<number> = new Set([404]);

const TRANSIENT_STATUSES: ReadonlySet<number> = new Set([401, 408, 425, 429]);

const LENGTH_REQUIRED = 411;

const UploadedFileSchema = Schema.Struct({ id: Schema.String });

export class StagedRequestRejected extends Schema.TaggedError<StagedRequestRejected>()(
  "StagedRequestRejected",
  { status: Schema.Number },
) {}

export class StagedRequestUnreachable extends Schema.TaggedError<StagedRequestUnreachable>()(
  "StagedRequestUnreachable",
  {},
) {}

export class StagedMessageGone extends Schema.TaggedError<StagedMessageGone>()(
  "StagedMessageGone",
  {},
) {}

export class StagedApi extends Context.Tag("@reintersect/dashboard/staged/StagedApi")<
  StagedApi,
  StagedApiShape
>() {}

interface StagedTransfer {
  readonly url: string;
  readonly product: string;
  readonly body: StagedUploadBody;
}

const isAccepted = (status: number) => status >= 200 && status < 300;

const failureFor = (status: number) => {
  if (GONE_STATUSES.has(status)) return new StagedMessageGone();
  if (status >= 500 || TRANSIENT_STATUSES.has(status)) return new StagedRequestUnreachable();

  return new StagedRequestRejected({ status });
};

const stagedPath = (messageId: string, action: "publish" | "drop" | "failed") =>
  `/chat/staged/${encodeURIComponent(messageId)}/${action}`;

const sendWithXhr = ({ url, product, body }: StagedTransfer) =>
  Effect.flatMap(Effect.runtime<never>(), (runtime) =>
    Effect.async<unknown, StagedRequestError>((resume) => {
      const request = new XMLHttpRequest();
      const shown = { current: -1 };

      request.open("POST", url);
      request.withCredentials = true;
      request.responseType = "json";
      request.setRequestHeader(PRODUCT_HEADER, product);
      request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
        const progress = percentSent(loaded, total);

        if (!lengthComputable || progress <= shown.current) return;

        shown.current = progress;
        Runtime.runFork(runtime)(body.onProgress(progress));
      };
      request.onerror = () => resume(Effect.fail(new StagedRequestUnreachable()));
      request.onload = () =>
        resume(
          isAccepted(request.status)
            ? Effect.succeed(request.response)
            : Effect.fail(failureFor(request.status)),
        );
      request.send(body.payload);

      return Effect.sync(() => request.abort());
    }),
  );

const uploadUrlOf = (apiOrigin: string) => `${apiOrigin}/files/upload`;

interface FileUploadOptions {
  readonly apiOrigin: string;
  readonly product: string;
  readonly blob: Blob;
  readonly fileName: string;
  readonly onProgress: (progress: number) => Effect.Effect<void>;
}

const fileTransfer = ({ apiOrigin, product, blob, fileName, onProgress }: FileUploadOptions) => {
  const payload = new FormData();

  appendFormFile(payload, { field: "file", file: blob, fileName: sanitizeFileName(fileName) });

  return { url: uploadUrlOf(apiOrigin), product, body: { payload, total: blob.size, onProgress } };
};

const uploadedId = (sent: Effect.Effect<unknown, StagedRequestError>) =>
  sent.pipe(
    Effect.flatMap(Schema.decodeUnknown(UploadedFileSchema)),
    Effect.map(({ id }) => id),
    Effect.catchTag("ParseError", () => Effect.fail(new StagedRequestRejected({ status: 200 }))),
  );

export const uploadFileWithXhr = (options: FileUploadOptions) =>
  uploadedId(sendWithXhr(fileTransfer(options)));

export const stagedApiLayer = (apiOrigin: string) =>
  Layer.effect(
    StagedApi,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const streaming = yield* Ref.make(requestStreamsSupported(uploadUrlOf(apiOrigin)));

      const accepted = <E, R>(
        response: Effect.Effect<HttpClientResponse.HttpClientResponse, E, R>,
      ) =>
        Effect.filterOrFail(
          response,
          ({ status }) => isAccepted(status),
          ({ status }) => failureFor(status),
        );

      const send = (request: HttpClientRequest.HttpClientRequest) =>
        client.execute(request).pipe(
          Effect.catchTag("RequestError", () => Effect.fail(new StagedRequestUnreachable())),
          accepted,
          Effect.catchTag("ResponseError", () => Effect.fail(new StagedRequestUnreachable())),
        );

      const formRequest = ({ url, product, body }: StagedTransfer) =>
        HttpClientRequest.post(url).pipe(
          HttpClientRequest.setHeader(PRODUCT_HEADER, product),
          HttpClientRequest.bodyFormData(body.payload),
        );

      const streamedUpload = (transfer: StagedTransfer) => {
        const { contentType, stream } = countedBody(
          transfer.body,
          () => new StagedRequestUnreachable(),
        );
        const asForm = Ref.set(streaming, false).pipe(Effect.andThen(send(formRequest(transfer))));

        return HttpClientRequest.post(transfer.url).pipe(
          HttpClientRequest.setHeader(PRODUCT_HEADER, transfer.product),
          HttpClientRequest.bodyStream(stream, { contentType }),
          (request) => client.execute(request),
          Effect.catchTag("RequestError", () => asForm),
          Effect.flatMap((response) =>
            Effect.if(response.status === LENGTH_REQUIRED, {
              onTrue: () => asForm,
              onFalse: () => Effect.succeed(response),
            }),
          ),
          accepted,
          Effect.catchTag("ResponseError", () => Effect.fail(new StagedRequestUnreachable())),
        );
      };

      const sendWithFetch = (transfer: StagedTransfer) =>
        Ref.get(streaming).pipe(
          Effect.flatMap((streams) =>
            Effect.if(streams, {
              onTrue: () => streamedUpload(transfer),
              onFalse: () => send(formRequest(transfer)),
            }),
          ),
          Effect.flatMap((response) => response.json),
          Effect.catchTag("ResponseError", () => Effect.fail(new StagedRequestUnreachable())),
        );

      const upload = ({ file, product, onProgress }: StagedUploadRequest) => {
        const transfer = fileTransfer({
          apiOrigin,
          product,
          blob: file.blob,
          fileName: file.fileName,
          onProgress,
        });

        return Option.match(Option.fromNullable(globalThis.XMLHttpRequest), {
          onNone: () => sendWithFetch(transfer),
          onSome: () => sendWithXhr(transfer),
        }).pipe(
          uploadedId,
          Effect.withSpan("stagedApi.upload", { attributes: { kind: file.kind } }),
        );
      };

      const publish = ({
        messageId,
        kind,
        content,
        conversationIds,
        product,
      }: StagedPublishRequest) =>
        HttpClientRequest.post(`${apiOrigin}${stagedPath(messageId, "publish")}`).pipe(
          HttpClientRequest.setHeader(PRODUCT_HEADER, product),
          HttpClientRequest.bodyUnsafeJson({ kind, content, ...conversationIds }),
          send,
          Effect.asVoid,
          Effect.withSpan("stagedApi.publish", { attributes: { kind } }),
        );

      const drop = ({ messageId, product }: StagedDropRequest) =>
        HttpClientRequest.post(`${apiOrigin}${stagedPath(messageId, "drop")}`).pipe(
          HttpClientRequest.setHeader(PRODUCT_HEADER, product),
          send,
          Effect.asVoid,
          Effect.withSpan("stagedApi.drop"),
        );

      const markFailed = ({ messageId, failedLocalIds, product }: StagedMarkFailedRequest) =>
        HttpClientRequest.post(`${apiOrigin}${stagedPath(messageId, "failed")}`).pipe(
          HttpClientRequest.setHeader(PRODUCT_HEADER, product),
          HttpClientRequest.bodyUnsafeJson({ failedLocalIds }),
          send,
          Effect.asVoid,
          Effect.withSpan("stagedApi.markFailed", {
            attributes: { failedCount: failedLocalIds.length },
          }),
        );

      return StagedApi.of({ upload, publish, drop, markFailed });
    }),
  ).pipe(
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
  );
