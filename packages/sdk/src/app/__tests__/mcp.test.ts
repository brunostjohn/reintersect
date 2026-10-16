import type { McpRequestExtra } from "@reintersect/sdk/mcp";
import { afterEach, describe, expect, it, vi } from "@effect/vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler, fromJsonSchema, McpServer } from "@modelcontextprotocol/server";
import { createReintersectApp, defineRoute, manifestOf } from "@reintersect/sdk/app";
import { callClaims, jwksFetch, makeSigner } from "#mcp/__tests__/tokens";

const ENDPOINT = "https://launchpad.example.com/api/reintersect";
const MCP_URL = "https://launchpad.example.com/api/mcp";

const QUERY_INPUT = {
  type: "object",
  properties: { query: { type: "string" } },
  required: ["query"],
} as const;

const mcpHandler = () =>
  createMcpHandler(
    ({ authInfo }) => {
      const server = new McpServer(
        { name: "launchpad", version: "1.0.0" },
        { capabilities: { tools: {} } },
      );

      server.registerTool(
        "search_deployments",
        {
          description: "Search deployments",
          inputSchema: fromJsonSchema<{ query: string }>(QUERY_INPUT),
          annotations: { readOnlyHint: true },
        },
        async ({ query }) => ({
          content: [
            {
              type: "text" as const,
              text: `${query} for ${String(Reflect.get(authInfo?.extra?.reintersect ?? {}, "memberId") ?? "anyone")}`,
            },
          ],
        }),
      );
      return server;
    },
    { legacy: "stateless" },
  );

const health = defineRoute({ method: "GET", path: "/health", handler: () => new Response("ok") });

const connect = async (
  fetch: (request: Request) => Promise<Response>,
  url = MCP_URL,
  token?: string,
) => {
  const client = new Client({ name: "test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    fetch: (input, init) =>
      fetch(
        new Request(input instanceof URL ? input.href : input, {
          ...init,
          headers: {
            ...Object.fromEntries(new Headers(init?.headers)),
            ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
          },
        }),
      ),
  });

  await client.connect(transport);
  return client;
};

const toolText = async (client: Client) => {
  const result = await client.callTool({
    name: "search_deployments",
    arguments: { query: "prod" },
  });

  return JSON.stringify(result.content);
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("app MCP", () => {
  it("serves an official MCP server at /mcp beside routes and derives the manifest URL", async () => {
    const app = createReintersectApp({ name: "Launchpad", hosting: "self", endpoint: ENDPOINT })
      .addRoute(health)
      .addMcp(mcpHandler(), { auth: "none" });
    const fetch = (request: Request) => app.fetch(request);
    const client = await connect(fetch);

    expect((await client.listTools()).tools.map(({ name }) => name)).toEqual([
      "search_deployments",
    ]);
    expect(await toolText(client)).toContain("prod for anyone");
    expect(
      await (await fetch(new Request("https://launchpad.example.com/api/health"))).text(),
    ).toBe("ok");
    expect(manifestOf(app).mcp).toEqual({ url: MCP_URL, auth: "none" });
    await client.close();
  });

  it("serves MCP when the host already stripped the app root", async () => {
    const app = createReintersectApp({
      name: "Launchpad",
      hosting: "self",
      endpoint: ENDPOINT,
    }).addMcp((request: Request) => mcpHandler().fetch(request), { auth: "oauth" });
    const client = await connect(
      (request) => app.fetch(request),
      "https://launchpad.example.com/mcp",
    );

    expect((await client.listTools()).tools).toHaveLength(1);
    expect(manifestOf(app).mcp).toEqual({ url: MCP_URL, auth: "oauth" });
    await client.close();
  });

  it("verifies Reintersect tokens for the derived audience and hands authInfo to the handler", async () => {
    const signer = await makeSigner("key_1");
    const jwksCalls: Array<string> = [];

    vi.stubGlobal(
      "fetch",
      jwksFetch(() => signer.jwks, jwksCalls),
    );

    const app = createReintersectApp({
      name: "Launchpad",
      hosting: "self",
      endpoint: ENDPOINT,
    }).addMcp(mcpHandler(), { auth: "reintersect" });
    const fetch = (request: Request) => app.fetch(request);
    const token = await signer.sign(callClaims(MCP_URL));
    const client = await connect(fetch, MCP_URL, token);

    expect(await toolText(client)).toContain("prod for member_1");
    await client.close();

    const anonymous = await fetch(new Request(MCP_URL, { method: "POST", body: "{}" }));
    const misaddressed = await fetch(
      new Request(MCP_URL, {
        method: "POST",
        body: "{}",
        headers: {
          authorization: `Bearer ${await signer.sign(callClaims("https://other.example.com/mcp"))}`,
        },
      }),
    );

    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("www-authenticate")).toContain("invalid_token");
    expect(misaddressed.status).toBe(401);
    expect(jwksCalls).toEqual(["https://api.reintersect.com/.well-known/reintersect/jwks.json"]);
  });

  it("binds Reintersect tokens to the app's id from addMcp or the hosted runtime", async () => {
    const signer = await makeSigner("key_1");

    vi.stubGlobal(
      "fetch",
      jwksFetch(() => signer.jwks, []),
    );

    const answer = (_request: Request, extra?: McpRequestExtra) =>
      Response.json({ app: extra?.authInfo?.extra.reintersect.appId });
    const selfHosted = (appId: string) =>
      createReintersectApp({ name: "Launchpad", hosting: "self", endpoint: ENDPOINT }).addMcp(
        answer,
        { auth: "reintersect", appId },
      );
    const hosted = createReintersectApp({ name: "Launchpad" }).addMcp(answer, {
      auth: "reintersect",
    });
    const token = await signer.sign(callClaims(MCP_URL));
    const hostedToken = await signer.sign(callClaims("https://launchpad.reintersect.app/mcp"));
    const selfHostedCall = (appId: string) =>
      selfHosted(appId).fetch(
        new Request(MCP_URL, { method: "POST", headers: { authorization: `Bearer ${token}` } }),
      );
    const hostedCall = (forwardedApp: string, env: Record<string, string>) =>
      hosted.fetch(
        new Request("https://dispatch.reintersect.app/mcp", {
          method: "POST",
          headers: {
            "reintersect-ingress": "dispatch",
            "reintersect-app": forwardedApp,
            authorization: `Bearer ${hostedToken}`,
          },
        }),
        env,
      );

    expect((await selfHostedCall("app_1")).status).toBe(200);
    expect((await selfHostedCall("app_other")).status).toBe(401);
    expect((await hostedCall("app_1", { REINTERSECT_HOSTED: "1" })).status).toBe(200);
    expect((await hostedCall("app_other", { REINTERSECT_HOSTED: "1" })).status).toBe(401);
    expect((await hostedCall("app_other", {})).status).toBe(200);
  });

  it("derives the hosted MCP URL from the slug and runtime root", () => {
    const app = createReintersectApp({ name: "Launchpad" }).addMcp(mcpHandler(), { auth: "oauth" });

    expect(manifestOf(app).mcp).toEqual({
      url: "https://launchpad.reintersect.app/mcp",
      auth: "oauth",
    });
    expect(manifestOf(app, { runtimeRoot: "staging.reintersect.app" }).mcp?.url).toBe(
      "https://launchpad.staging.reintersect.app/mcp",
    );
  });

  it("rejects a second MCP server, a missing auth mode and handlers that are not fetch-shaped", () => {
    const app = createReintersectApp({ name: "Launchpad" }).addMcp(mcpHandler(), { auth: "none" });
    const addAgain = Reflect.get(app, "addMcp") as (handler: unknown, options: unknown) => unknown;
    const addPlain = Reflect.get(createReintersectApp({ name: "Plain" }), "addMcp") as (
      handler: unknown,
      options?: unknown,
    ) => unknown;

    expect(() => addAgain(mcpHandler(), { auth: "none" })).toThrow(/already part of this app/u);
    expect(() => addPlain(mcpHandler())).toThrow(/needs \{ auth/u);
    expect(() => addPlain({ handle: () => undefined }, { auth: "none" })).toThrow(
      /fetch-style MCP handler/u,
    );
  });

  it("verifies hosted calls against the runtime host's audience and reports key outages", async () => {
    const signer = await makeSigner("key_1");
    const available = { value: true };

    vi.stubGlobal("fetch", (input: string | URL | Request) =>
      available.value
        ? jwksFetch(() => signer.jwks, [])(input)
        : Promise.resolve(new Response("down", { status: 503 })),
    );

    const app = createReintersectApp({ name: "Launchpad" }).addMcp(
      (_request: Request, extra?: McpRequestExtra) =>
        Response.json({ member: extra?.authInfo?.extra.reintersect.memberId }),
      { auth: "reintersect" },
    );
    const call = async (audience: string) =>
      app.fetch(
        new Request("https://dispatch.staging.reintersect.app/mcp", {
          method: "POST",
          headers: {
            "reintersect-ingress": "dispatch",
            authorization: `Bearer ${await signer.sign(callClaims(audience))}`,
          },
        }),
      );

    expect(await (await call("https://launchpad.staging.reintersect.app/mcp")).json()).toEqual({
      member: "member_1",
    });
    expect((await call("https://launchpad.reintersect.app/mcp")).status).toBe(401);

    const fresh = createReintersectApp({ name: "Outage" }).addMcp(() => new Response("never"), {
      auth: "reintersect",
    });

    available.value = false;
    expect(
      (
        await fresh.fetch(
          new Request("https://outage.reintersect.app/mcp", {
            method: "POST",
            headers: {
              "reintersect-ingress": "inbound",
              authorization: `Bearer ${await signer.sign(callClaims("https://outage.reintersect.app/mcp"))}`,
            },
          }),
        )
      ).status,
    ).toBe(503);
  });
});
