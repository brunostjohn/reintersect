import type { FetchLike } from "@modelcontextprotocol/client";
import { Effect } from "effect";
import { PinnedFetch } from "#services/linkFetch/pinnedFetch";
import { LinkDnsResolver } from "#services/linkFetch/ssrfGuard";
import { httpsPinnedFetch } from "#services/mcp/guardedFetch";

const INSECURE_MESSAGE = "MCP servers must use https";

export class McpClientEgress extends Effect.Service<McpClientEgress>()(
  "@reintersect/effect/McpClientEgress",
  {
    dependencies: [LinkDnsResolver.Default, PinnedFetch.Default],
    effect: Effect.gen(function* () {
      const pinnedFor = yield* httpsPinnedFetch(INSECURE_MESSAGE);

      const guardedFetch: FetchLike = async (input, init) =>
        (await pinnedFor(input))(input, { ...init, redirect: "manual" });

      return { fetch: guardedFetch };
    }),
  },
) {}
