import type { FetchLike } from "@modelcontextprotocol/client";
import { Duration, Effect } from "effect";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";
import { limitedResponse } from "#services/mcp/client/bounded";
import { httpsPinnedFetch, isHttpsUrl } from "#services/mcp/guardedFetch";
import { MCP_OAUTH_FETCH_TIMEOUT, MCP_OAUTH_RESPONSE_MAX_BYTES } from "./constants";

const INSECURE_MESSAGE = "Authorization endpoints must use https";

const timeoutSignal = (signal: AbortSignal | null | undefined) => {
  const timeout = AbortSignal.timeout(Duration.toMillis(MCP_OAUTH_FETCH_TIMEOUT));

  return signal ? AbortSignal.any([signal, timeout]) : timeout;
};

export const boundedOAuthFetch =
  (fetch: FetchLike): FetchLike =>
  async (input, init) =>
    limitedResponse(
      await fetch(input, { ...init, redirect: "manual", signal: timeoutSignal(init?.signal) }),
      MCP_OAUTH_RESPONSE_MAX_BYTES,
    );

export class McpOAuthEgress extends Effect.Service<McpOAuthEgress>()(
  "@reintersect/effect/McpOAuthEgress",
  {
    dependencies: [LinkDnsResolver.Default, PinnedFetch.Default],
    effect: Effect.gen(function* () {
      const pinnedFor = yield* httpsPinnedFetch(INSECURE_MESSAGE);

      const guardedFetch: FetchLike = async (input, init) =>
        boundedOAuthFetch(await pinnedFor(input))(input, init);

      return { fetch: guardedFetch, isSecureEndpoint: isHttpsUrl };
    }),
  },
) {}
