import type { FetchLinkImageOptions, LinkImage, LinkPage } from "#services/linkFetch/types";
import { Headers, HttpClient, type HttpClientResponse } from "@effect/platform";
import { Array, Duration, Effect, Match, Option, Stream } from "effect";
import {
  type LinkBlockedError,
  LinkInvalidUrlError,
  LinkNotHtmlError,
  LinkTimeoutError,
  LinkTooLargeError,
  LinkUnreachableError,
  LinkUpstreamStatusError,
} from "#errors/linkFetch";
import { parseLinkUrl } from "#links/schema";
import { decodeHtml } from "#services/linkFetch/charset";
import { assertPublicUrl, type LinkDnsResolver, linkHost } from "#services/linkFetch/ssrfGuard";

export const LINK_FETCH_USER_AGENT =
  "Mozilla/5.0 (compatible; ReintersectBot/1.0; +https://reintersect.com)";
export const LINK_FETCH_TIMEOUT = Duration.seconds(8);
export const LINK_FETCH_MAX_REDIRECTS = 3;
export const LINK_HTML_MAX_BYTES = 1_048_576;
export const LINK_PDF_MAX_BYTES = 10_485_760;
export const LINK_PAGE_ACCEPT =
  "text/html,application/xhtml+xml;q=0.9,application/pdf;q=0.8,*/*;q=0.1";
export const LINK_IMAGE_ACCEPT = "image/*";

const REDIRECT_STATUSES: ReadonlyArray<number> = [301, 302, 303, 307, 308];
const HTML_MEDIA_TYPES: ReadonlyArray<string> = ["text/html", "application/xhtml+xml"];
const PDF_MEDIA_TYPE = "application/pdf";
const IMAGE_MEDIA_TYPE_PREFIX = "image/";
const UNREACHABLE_MESSAGE = "The host did not answer";
const UPSTREAM_STATUS_MESSAGE = "The host answered with an unusable status";
const TOO_LARGE_MESSAGE = "The response is larger than the fetch limit";
const NOT_IMAGE_MESSAGE = "The host answered with an unusable content type";
const INVALID_URL_MESSAGE = "The address is not a fetchable http or https URL";
const TIMEOUT_MESSAGE = "The host did not answer in time";

const mediaTypeOf = (contentType: string) => contentType.split(";")[0].trim().toLowerCase();

const contentTypeOf = (response: HttpClientResponse.HttpClientResponse) =>
  Headers.get(response.headers, "content-type").pipe(Option.getOrElse(() => ""));

const concatBytes = (chunks: ReadonlyArray<Uint8Array>, size: number) => {
  const bytes = new Uint8Array(size);

  Array.reduce(chunks, 0, (offset, chunk) => {
    bytes.set(chunk, offset);
    return offset + chunk.byteLength;
  });

  return bytes;
};

type LinkBodyOverflow = "fail" | "truncate";

interface CappedBody {
  readonly chunks: ReadonlyArray<Uint8Array>;
  readonly size: number;
  readonly truncated: boolean;
}

const EMPTY_CAPPED_BODY: CappedBody = { chunks: [], size: 0, truncated: false };

interface CollectBodyOptions {
  readonly host: string;
  readonly limitBytes: number;
  readonly overflow: LinkBodyOverflow;
  readonly response: HttpClientResponse.HttpClientResponse;
}

const collectCappedBody = ({ host, limitBytes, overflow, response }: CollectBodyOptions) =>
  Stream.runFoldWhileEffect(
    response.stream,
    EMPTY_CAPPED_BODY,
    (accumulator) => !accumulator.truncated,
    (accumulator, chunk: Uint8Array) => {
      const size = accumulator.size + chunk.byteLength;

      if (size <= limitBytes) {
        return Effect.succeed({ chunks: [...accumulator.chunks, chunk], size, truncated: false });
      }

      return overflow === "fail"
        ? Effect.fail(new LinkTooLargeError({ host, limitBytes, message: TOO_LARGE_MESSAGE }))
        : Effect.succeed({
            chunks: [...accumulator.chunks, chunk.subarray(0, limitBytes - accumulator.size)],
            size: limitBytes,
            truncated: true,
          });
    },
  ).pipe(
    Effect.map(({ chunks, size, truncated }) => ({ bytes: concatBytes(chunks, size), truncated })),
    Effect.catchTag("ResponseError", () =>
      Effect.fail(new LinkUnreachableError({ host, message: UNREACHABLE_MESSAGE })),
    ),
  );

interface HopOptions {
  readonly accept: string;
  readonly remainingHops: number;
  readonly url: URL;
}

interface HopResult {
  readonly response: HttpClientResponse.HttpClientResponse;
  readonly url: URL;
}

type HopError = LinkBlockedError | LinkUnreachableError | LinkUpstreamStatusError;

const fetchHop = (
  options: HopOptions,
): Effect.Effect<HopResult, HopError, HttpClient.HttpClient | LinkDnsResolver> =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const host = linkHost(options.url);
    const unreachable = () =>
      Effect.fail(new LinkUnreachableError({ host, message: UNREACHABLE_MESSAGE }));

    yield* assertPublicUrl(options.url).pipe(Effect.catchTag("LinkDnsError", unreachable));

    const response = yield* client
      .get(options.url, {
        headers: { accept: options.accept, "user-agent": LINK_FETCH_USER_AGENT },
      })
      .pipe(Effect.catchTags({ RequestError: unreachable, ResponseError: unreachable }));

    yield* Effect.annotateCurrentSpan({ host, status: response.status });

    const redirect = REDIRECT_STATUSES.includes(response.status)
      ? Headers.get(response.headers, "location").pipe(
          Option.flatMap(Option.liftThrowable((value: string) => new URL(value, options.url))),
        )
      : Option.none<URL>();

    if (Option.isSome(redirect) && options.remainingHops > 0) {
      return yield* fetchHop({
        accept: options.accept,
        remainingHops: options.remainingHops - 1,
        url: redirect.value,
      });
    }

    if (response.status < 200 || response.status > 299) {
      return yield* new LinkUpstreamStatusError({
        host,
        status: response.status,
        message: UPSTREAM_STATUS_MESSAGE,
      });
    }

    return { response, url: options.url };
  });

const fetchFinal = (url: string, accept: string) =>
  Effect.gen(function* () {
    const target = yield* Option.match(parseLinkUrl(url), {
      onNone: () => Effect.fail(new LinkInvalidUrlError({ message: INVALID_URL_MESSAGE })),
      onSome: Effect.succeed,
    });

    const { response, url: finalUrl } = yield* fetchHop({
      accept,
      remainingHops: LINK_FETCH_MAX_REDIRECTS,
      url: target,
    });

    return {
      contentType: contentTypeOf(response),
      finalUrl,
      host: linkHost(finalUrl),
      response,
    };
  });

const withFetchTimeout = <A, E, R>(effect: Effect.Effect<A, E, R>, url: string) =>
  Effect.timeoutFail(effect, {
    duration: LINK_FETCH_TIMEOUT,
    onTimeout: () =>
      new LinkTimeoutError({
        host: Option.match(parseLinkUrl(url), { onNone: () => "", onSome: linkHost }),
        message: TIMEOUT_MESSAGE,
      }),
  });

export const fetchLinkPage = Effect.fn("linkFetch.fetchPage")(function* (url: string) {
  const { contentType, finalUrl, host, response } = yield* fetchFinal(url, LINK_PAGE_ACCEPT);

  const mediaType = mediaTypeOf(contentType);
  const page = { contentType, finalUrl: finalUrl.toString() };

  yield* Effect.annotateCurrentSpan({ mediaType });

  return yield* Match.value(mediaType).pipe(
    Match.when(
      (type) => HTML_MEDIA_TYPES.includes(type),
      () =>
        collectCappedBody({
          host,
          limitBytes: LINK_HTML_MAX_BYTES,
          overflow: "truncate",
          response,
        }).pipe(
          Effect.map(
            ({ bytes, truncated }): LinkPage => ({
              ...page,
              kind: "html",
              html: decodeHtml(bytes, contentType),
              truncated,
            }),
          ),
        ),
    ),
    Match.when(PDF_MEDIA_TYPE, () =>
      collectCappedBody({ host, limitBytes: LINK_PDF_MAX_BYTES, overflow: "fail", response }).pipe(
        Effect.map(({ bytes }): LinkPage => ({ ...page, kind: "pdf", bytes, truncated: false })),
      ),
    ),
    Match.orElse(() => Effect.succeed<LinkPage>({ ...page, kind: "other", truncated: false })),
  );
}, withFetchTimeout);

export const fetchLinkImage = Effect.fn("linkFetch.fetchImage")(function* (
  url: string,
  options: FetchLinkImageOptions,
) {
  const { contentType, finalUrl, host, response } = yield* fetchFinal(url, LINK_IMAGE_ACCEPT);

  if (!mediaTypeOf(contentType).startsWith(IMAGE_MEDIA_TYPE_PREFIX)) {
    return yield* new LinkNotHtmlError({ host, contentType, message: NOT_IMAGE_MESSAGE });
  }

  const { bytes } = yield* collectCappedBody({
    host,
    limitBytes: options.maxBytes,
    overflow: "fail",
    response,
  });

  return { bytes, contentType, finalUrl: finalUrl.toString() } satisfies LinkImage;
}, withFetchTimeout);
