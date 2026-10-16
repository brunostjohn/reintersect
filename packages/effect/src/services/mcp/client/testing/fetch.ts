import type { FetchLike } from "@modelcontextprotocol/client";
import { Array, Layer, Option, Record, Schema } from "effect";
import { McpClientEgress } from "#services/mcp/client/egress";

const BEARER_PREFIX = "Bearer ";

const RpcBodySchema = Schema.Struct({
  method: Schema.optional(Schema.String),
  params: Schema.optional(Schema.Struct({ name: Schema.optional(Schema.String) })),
});

export interface RecordedMcpRequest {
  readonly host: string;
  readonly httpMethod: string;
  readonly rpcMethod: string | undefined;
  readonly token: string | undefined;
}

export interface McpFixtureHost {
  readonly handle: (request: Request, token: string) => Promise<Response>;
  readonly rejectedTokens?: ReadonlyArray<string>;
  readonly scopedTools?: Readonly<Record<string, string>>;
}

const unauthorized = () =>
  Response.json(
    { error: "invalid_token" },
    { status: 401, headers: { "www-authenticate": 'Bearer error="invalid_token"' } },
  );

const insufficientScope = (scope: string) =>
  Response.json(
    { error: "insufficient_scope" },
    {
      status: 403,
      headers: { "www-authenticate": `Bearer error="insufficient_scope", scope="${scope}"` },
    },
  );

const rpcBodyOf = async (request: Request) =>
  request.method === "POST"
    ? Schema.decodeUnknownOption(RpcBodySchema)(await request.clone().json())
    : Option.none();

export const routedMcpFetch =
  (
    hosts: Readonly<Record<string, McpFixtureHost>>,
    record: (request: RecordedMcpRequest) => void = () => undefined,
  ): FetchLike =>
  async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const body = await rpcBodyOf(request);
    const authorization = request.headers.get("authorization") ?? "";
    const token = authorization.startsWith(BEARER_PREFIX)
      ? authorization.slice(BEARER_PREFIX.length)
      : undefined;
    const rpcMethod = Option.getOrUndefined(Option.flatMapNullable(body, ({ method }) => method));

    record({ host: url.host, httpMethod: request.method, rpcMethod, token });

    const host = Record.get(hosts, url.host);

    if (Option.isNone(host)) return new Response(null, { status: 404 });
    if (token === undefined || Array.contains(host.value.rejectedTokens ?? [], token))
      return unauthorized();

    const toolName = Option.flatMapNullable(body, ({ params }) => params?.name);
    const requiredScope = Option.flatMap(toolName, (name) =>
      Record.get(host.value.scopedTools ?? {}, name),
    );

    if (Option.isSome(requiredScope) && !token.includes(`scope:${requiredScope.value}`))
      return insufficientScope(requiredScope.value);

    return host.value.handle(request, token);
  };

export const mcpClientEgressTestLayer = (fetch: FetchLike) =>
  Layer.succeed(McpClientEgress, McpClientEgress.make({ fetch }));
