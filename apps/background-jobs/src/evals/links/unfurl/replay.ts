import type { LinkFetchError } from "@reintersect/effect/errors";
import type {
  UnfurlActual,
  UnfurlExpected,
  UnfurlFixture,
  UnfurlMeta,
  UnfurlMismatch,
} from "#evals/links/types";
import type { PageSource, WebPageUnsupportedError } from "#jobs/crawlWebPage/types";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import {
  Firecrawl,
  FirecrawlError,
  FirecrawlNotConfiguredCause,
  LinkDnsResolver,
  LinkFetcher,
  PinnedFetch,
} from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, pipe } from "effect";
import { readPageBody } from "#jobs/crawlWebPage/body";
import { faviconCandidateUrls } from "#jobs/crawlWebPage/favicon";
import { crawlFailureOf, fetchPageSource } from "#jobs/crawlWebPage/metadata";
import { readUnfurlFixtures, unfurlCorpusHash } from "./fixtures";

const PUBLIC_FIXTURE_ADDRESS = "93.184.216.34";
const HEAD_CLOSE = "</head>";
const PAD_BYTE = 0x20;
const EXCERPT_PREVIEW_CHARS = 160;
const META_FIELDS: ReadonlyArray<keyof UnfurlMeta> = [
  "title",
  "description",
  "siteName",
  "image",
  "canonicalUrl",
  "favicon",
  "type",
];

export const UNFURL_ASSERTIONS_PER_FIXTURE = 4;

const paddedPage = (page: Uint8Array, padBytes: number | undefined) => {
  if (padBytes === undefined) return page;

  const headClose = new TextDecoder("latin1").decode(page).indexOf(HEAD_CLOSE);
  const at = headClose === -1 ? page.byteLength : headClose + HEAD_CLOSE.length;
  const padded = new Uint8Array(page.byteLength + padBytes).fill(PAD_BYTE);

  padded.set(page.subarray(0, at), 0);
  padded.set(page.subarray(at), at + padBytes);

  return padded;
};

const fixtureClient = ({ page, request }: UnfurlFixture) => {
  const hops = request.hops ?? [];
  const contentType = pipe(
    Option.fromNullable(request.charsetHeader),
    Option.match({
      onNone: () => request.contentType,
      onSome: (charset) => `${request.contentType}; charset=${charset}`,
    }),
  );
  const locations = Array.scan(hops, new URL(request.url).toString(), (from, { location }) =>
    new URL(location, from).toString(),
  );
  const redirects = new Map(Array.zip(locations, hops));
  const finalUrl = locations[hops.length];
  const body = new Uint8Array(paddedPage(page, request.padHeadBytes));

  return HttpClient.make((outgoing: HttpClientRequest.HttpClientRequest, url: URL) => {
    const hop = redirects.get(url.toString());
    const response =
      hop === undefined
        ? new Response(url.toString() === finalUrl ? body : null, {
            status: request.status,
            headers: { "content-type": contentType },
          })
        : new Response(null, { status: hop.status, headers: { location: hop.location } });

    return Effect.succeed(HttpClientResponse.fromWeb(outgoing, response));
  });
};

const fixtureLayer = (fixture: UnfurlFixture) =>
  Layer.mergeAll(
    LinkFetcher.DefaultWithoutDependencies.pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.succeed(HttpClient.HttpClient, fixtureClient(fixture)),
          Layer.succeed(
            LinkDnsResolver,
            LinkDnsResolver.make({ lookup: () => Effect.succeed([PUBLIC_FIXTURE_ADDRESS]) }),
          ),
          PinnedFetch.Default,
        ),
      ),
    ),
    Layer.succeed(
      Firecrawl,
      Firecrawl.make({
        scrapeMarkdown: () =>
          Effect.fail(
            new FirecrawlError({
              message: "Firecrawl is not part of the unfurl replay",
              cause: new FirecrawlNotConfiguredCause(),
              retryable: false,
            }),
          ),
      }),
    ),
  );

const metaOf = (source: PageSource): UnfurlMeta => ({
  title: source.meta.title,
  description: source.meta.description,
  siteName: source.meta.siteName,
  image: source.kind === "pdf" ? null : source.imageUrl,
  canonicalUrl: source.meta.canonicalUrl,
  favicon:
    source.kind === "html"
      ? Option.getOrNull(Array.head(faviconCandidateUrls(source.iconCandidates, source.finalUrl)))
      : null,
  type: source.meta.ogType,
});

const failedWith = (error: LinkFetchError | WebPageUnsupportedError) =>
  Effect.succeed<UnfurlActual>({
    meta: null,
    excerpt: null,
    failure: crawlFailureOf(error).failure,
    route: null,
  });

const replayActual = (fixture: UnfurlFixture) =>
  fetchPageSource(fixture.request.url).pipe(
    Effect.flatMap((source) =>
      Effect.map(
        source.kind === "html" ? readPageBody(source) : Effect.succeedNone,
        (body): UnfurlActual => ({
          meta: metaOf(source),
          excerpt: Option.getOrNull(Option.map(body, ({ text }) => text)),
          failure: null,
          route: source.kind,
        }),
      ),
    ),
    Effect.catchTags({
      LinkBlockedError: failedWith,
      LinkInvalidUrlError: failedWith,
      LinkTimeoutError: failedWith,
      LinkTooLargeError: failedWith,
      LinkUnreachableError: failedWith,
      LinkUpstreamStatusError: failedWith,
      WebPageUnsupportedError: failedWith,
    }),
    Effect.provide(fixtureLayer(fixture)),
  );

const metaMismatches = (expected: UnfurlMeta | null, actual: UnfurlMeta | null) => {
  if (expected === null || actual === null) {
    return expected === actual ? [] : [{ field: "meta", expected, actual }];
  }

  return Array.filterMap(META_FIELDS, (field) =>
    expected[field] === actual[field]
      ? Option.none()
      : Option.some({ field: `meta.${field}`, expected: expected[field], actual: actual[field] }),
  );
};

const excerptMatches = (expected: UnfurlExpected["excerpt"], actual: string | null) => {
  if (expected === null || actual === null) return expected === actual;

  return actual.startsWith(expected.startsWith) && actual.length <= expected.maxChars;
};

export const scoreUnfurl = (expected: UnfurlExpected, actual: UnfurlActual) => {
  const excerpt: ReadonlyArray<UnfurlMismatch> = excerptMatches(expected.excerpt, actual.excerpt)
    ? []
    : [
        {
          field: "excerpt",
          expected: expected.excerpt,
          actual:
            actual.excerpt === null
              ? null
              : {
                  preview: actual.excerpt.slice(0, EXCERPT_PREVIEW_CHARS),
                  chars: actual.excerpt.length,
                },
        },
      ];
  const scalars = Array.filterMap(["failure", "route"] as const, (field) =>
    expected[field] === actual[field]
      ? Option.none()
      : Option.some({ field, expected: expected[field], actual: actual[field] }),
  );

  return [...metaMismatches(expected.meta, actual.meta), ...excerpt, ...scalars];
};

export const replayUnfurlFixture = Effect.fn("evals.links.unfurl.replayFixture")(function* (
  fixture: UnfurlFixture,
) {
  const actual = yield* replayActual(fixture);

  const mismatches = scoreUnfurl(fixture.expected, actual);

  return {
    fixture: fixture.name,
    passed: mismatches.length === 0,
    route: actual.route,
    failure: actual.failure,
    excerptChars: actual.excerpt?.length ?? null,
    mismatches,
  };
});

export const replayUnfurlCorpus = Effect.fn("evals.links.unfurl.replayCorpus")(function* (
  directory: string,
) {
  const fixtures = yield* readUnfurlFixtures(directory);

  const results = yield* Effect.forEach(fixtures, replayUnfurlFixture);
  const failed = Array.filter(results, ({ passed }) => !passed);

  return {
    mode: "unfurl-replay" as const,
    directory,
    corpusHash: unfurlCorpusHash(fixtures),
    diagnostic: { modelCalls: 0 as const },
    summary: {
      fixtures: results.length,
      passed: results.length - failed.length,
      failed: failed.length,
      assertions: results.length * UNFURL_ASSERTIONS_PER_FIXTURE,
      failedAssertions: Array.reduce(failed, 0, (total, { mismatches }) => {
        const fields = new Set(Array.map(mismatches, ({ field }) => field.split(".")[0]));

        return total + fields.size;
      }),
    },
    results,
  };
});
