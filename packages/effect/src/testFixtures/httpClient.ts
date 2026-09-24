import type { HttpBody, UrlParams } from "@effect/platform";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { Effect, Layer } from "effect";

export interface RecordedHttpRequest<TBody = unknown> {
  readonly method: string;
  readonly url: string;
  readonly urlParams: UrlParams.UrlParams;
  readonly authorization: string | undefined;
  readonly body: TBody;
}

export interface RecordingHttpClientOptions<TBody> {
  readonly sent: Array<RecordedHttpRequest<TBody>>;
  readonly reply: (request: HttpClientRequest.HttpClientRequest, attempt: number) => Response;
}

const requestBody = (request: HttpClientRequest.HttpClientRequest) =>
  request.body._tag === "Uint8Array"
    ? JSON.parse(new TextDecoder().decode((request.body as HttpBody.Uint8Array).body))
    : null;

export const recordingHttpClient = <TBody>({ sent, reply }: RecordingHttpClientOptions<TBody>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      const attempt = sent.length;

      sent.push({
        method: request.method,
        url: request.url,
        urlParams: request.urlParams,
        authorization: request.headers.authorization,
        body: requestBody(request),
      });

      return Effect.succeed(HttpClientResponse.fromWeb(request, reply(request, attempt)));
    }),
  );

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export const redirectResponse = (location: string) =>
  new Response(null, { status: 302, headers: { location } });
