import { FetchHttpClient, HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Cause, Context, Effect, Exit, FiberRef, Layer, Option } from "effect";
import { LINK_HTML_MAX_BYTES } from "#services/linkFetch/fetch";
import { parseHtmlMeta } from "#services/linkFetch/htmlMeta";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkFetcher } from "#services/linkFetch/service";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";

const PAGE = `<html><head><meta property="og:title" content="A page"></head><body>ignored</body></html>`;

interface UpstreamCall {
  readonly headers: Readonly<Record<string, string>>;
  readonly redirect: RequestRedirect | undefined;
}

const upstream = (calls: UpstreamCall[], body: string) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, _url, _signal, fiber) => {
      const requestInit = Context.getOption(
        fiber.getFiberRef(FiberRef.currentContext),
        FetchHttpClient.RequestInit,
      );

      calls.push({
        headers: request.headers,
        redirect: Option.getOrUndefined(Option.map(requestInit, (init) => init.redirect)),
      });

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(body, { headers: { "content-type": "text/html" } }),
        ),
      );
    }),
  );

const resolver = (addresses: ReadonlyArray<string>) =>
  Layer.succeed(
    LinkDnsResolver,
    LinkDnsResolver.make({ lookup: () => Effect.succeed([...addresses]) }),
  );

interface FetcherLayerOptions {
  readonly addresses: ReadonlyArray<string>;
  readonly body: string;
  readonly calls: UpstreamCall[];
}

const fetcherLayer = ({ addresses, body, calls }: FetcherLayerOptions) =>
  LinkFetcher.DefaultWithoutDependencies.pipe(
    Layer.provide(Layer.mergeAll(upstream(calls, body), resolver(addresses), PinnedFetch.Default)),
  );

describe("LinkFetcher", () => {
  it.effect("fetches with the crawler identity, no cookies, and manual redirects", () => {
    const calls: UpstreamCall[] = [];

    return Effect.gen(function* () {
      const fetcher = yield* LinkFetcher;

      const result = yield* fetcher.fetchPage("https://example.com/a");

      expect(parseHtmlMeta(result.html ?? "", result.finalUrl).title).toBe("A page");
      expect(calls[0]?.headers["user-agent"]).toContain("ReintersectBot/1.0");
      expect(calls[0]?.headers.cookie).toBeUndefined();
      expect(calls[0]?.redirect).toBe("manual");
    }).pipe(Effect.provide(fetcherLayer({ addresses: ["93.184.216.34"], body: PAGE, calls })));
  });

  it.effect("reads the head of a page larger than the html cap", () => {
    const calls: UpstreamCall[] = [];

    return Effect.gen(function* () {
      const fetcher = yield* LinkFetcher;

      const result = yield* fetcher.fetchPage("https://example.com/a");

      expect(parseHtmlMeta(result.html ?? "", result.finalUrl).title).toBe("A page");
    }).pipe(
      Effect.provide(
        fetcherLayer({
          addresses: ["93.184.216.34"],
          body: PAGE.padEnd(LINK_HTML_MAX_BYTES + 4096, "a"),
          calls,
        }),
      ),
    );
  });

  it.effect("surfaces the guard failure of a blocked host", () => {
    const calls: UpstreamCall[] = [];

    return Effect.gen(function* () {
      const fetcher = yield* LinkFetcher;

      const exit = yield* fetcher
        .fetchImage("https://example.com/one.png", { maxBytes: 1024 })
        .pipe(Effect.exit);

      expect(
        Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined,
      ).toMatchObject({ _tag: "LinkBlockedError", host: "example.com" });
      expect(calls).toHaveLength(0);
    }).pipe(Effect.provide(fetcherLayer({ addresses: ["169.254.169.254"], body: PAGE, calls })));
  });
});
