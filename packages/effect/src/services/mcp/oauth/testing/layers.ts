import type { FetchLike } from "@modelcontextprotocol/client";
import { generateKeyPairSync } from "node:crypto";
import { Effect, Layer } from "effect";
import { boundedOAuthFetch, McpOAuthEgress } from "#services/mcp/oauth/egress";

export const MCP_OAUTH_TEST_BASE_URL = "https://api.reintersect.test";

export const generateClientKeyJson = () =>
  JSON.stringify({
    ...generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }),
    alg: "ES256",
    use: "sig",
    kid: "mcp-client-test",
  });

export interface RecordedOAuthRequest {
  readonly method: string;
  readonly url: string;
  readonly body: string | undefined;
}

export const mcpOAuthEgressTestLayer = (
  record: (request: RecordedOAuthRequest) => void,
  fetchFn: FetchLike = boundedOAuthFetch((input, init) => fetch(input, init)),
) =>
  Layer.succeed(
    McpOAuthEgress,
    McpOAuthEgress.make({
      fetch: (input, init) => {
        record({
          method: init?.method ?? "GET",
          url: String(input),
          body: init?.body === undefined || init.body === null ? undefined : String(init.body),
        });

        return fetchFn(input, init);
      },
      isSecureEndpoint: () => true,
    }),
  );

export type BegunMcpConnect =
  | { readonly _tag: "Authorize"; readonly authorizationUrl: string }
  | { readonly _tag: "Ready" };

export const authorizationUrlOf = (begun: BegunMcpConnect) =>
  begun._tag === "Authorize"
    ? Effect.succeed(begun.authorizationUrl)
    : Effect.dieMessage("The connector needed no authorization");
