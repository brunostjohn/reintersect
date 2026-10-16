import type { FetchLike } from "@modelcontextprotocol/client";
import { Effect } from "effect";
import { LinkBlockedError } from "#errors/linkFetch";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { assertPublicUrl, type LinkDnsResolver, linkHost } from "#services/linkFetch/ssrfGuard";
import { runForSdk } from "#services/mcp/oauth/sdk";

const HTTPS_PROTOCOL = "https:";

export const isHttpsUrl = (candidate: string) =>
  URL.canParse(candidate) && new URL(candidate).protocol === HTTPS_PROTOCOL;

export const httpsPinnedFetch = Effect.fn("mcp.httpsPinnedFetch")(function* (
  insecureMessage: string,
) {
  const pinned = yield* PinnedFetch;
  const run = runForSdk(yield* Effect.runtime<LinkDnsResolver>());

  const guard = (url: URL) =>
    url.protocol === HTTPS_PROTOCOL
      ? assertPublicUrl(url)
      : Effect.fail(new LinkBlockedError({ host: linkHost(url), message: insecureMessage }));

  return async (input: Parameters<FetchLike>[0]) =>
    pinned.to(await run(guard(new URL(String(input)))));
});
