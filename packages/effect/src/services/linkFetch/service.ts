import type { FetchLinkImageOptions } from "#services/linkFetch/types";
import { FetchHttpClient, HttpClient } from "@effect/platform";
import { Context, Effect } from "effect";
import { fetchLinkImage, fetchLinkPage } from "#services/linkFetch/fetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";

const MANUAL_REDIRECT_REQUEST_INIT: globalThis.RequestInit = { redirect: "manual" };

export class LinkFetcher extends Effect.Service<LinkFetcher>()(
  "@reintersect/effect/services/LinkFetcher",
  {
    dependencies: [LinkDnsResolver.Default],
    effect: Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const resolver = yield* LinkDnsResolver;

      const context = Context.make(HttpClient.HttpClient, client).pipe(
        Context.add(LinkDnsResolver, resolver),
        Context.add(FetchHttpClient.RequestInit, MANUAL_REDIRECT_REQUEST_INIT),
      );

      return {
        fetchPage: (url: string) => fetchLinkPage(url).pipe(Effect.provide(context)),
        fetchImage: (url: string, options: FetchLinkImageOptions) =>
          fetchLinkImage(url, options).pipe(Effect.provide(context)),
      };
    }),
  },
) {}
