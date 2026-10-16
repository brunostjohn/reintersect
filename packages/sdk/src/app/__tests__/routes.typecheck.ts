import type { Equal, Expect } from "./expect";
import {
  createReintersectApp,
  defineBlock,
  defineMessageAction,
  defineRoute,
  type FetchHandler,
  type RouteParams,
  type RoutesWidenNothing,
  secret,
} from "@reintersect/sdk/app";
import {
  defineBlock as defineEffectBlock,
  defineRoute as defineEffectRoute,
} from "@reintersect/sdk/effect/app";
import { Effect, Schema } from "effect";
import { z } from "zod";

const GoNoGo = defineBlock({
  type: "go-no-go",
  props: z.object({ title: z.string() }),
  state: z.object({ status: z.enum(["open", "shipped"]) }),
  initialState: { status: "open" },
}).render(() => null);

export const issueHook = defineRoute({
  method: "POST",
  path: "/hooks/:provider/:id",
  handler: ({ params, request, url }) => {
    const _params: Expect<
      Equal<typeof params, { readonly provider: string; readonly id: string }>
    > = true;
    const _request: Expect<Equal<typeof request, Request>> = true;
    const _url: Expect<Equal<typeof url, URL>> = true;
    return new Response(params.id);
  },
});

export type RestCheck = Expect<Equal<RouteParams<"/files/*">, { readonly rest: string }>>;
export type RootCheck = Expect<Equal<RouteParams<"/">, Record<never, never>>>;

// @ts-expect-error /reintersect is reserved for deliveries
defineRoute({ method: "POST", path: "/reintersect", handler: () => new Response() });

// @ts-expect-error /mcp and everything below it is reserved for the MCP server
defineRoute({ method: "GET", path: "/mcp/sse", handler: () => new Response() });

// @ts-expect-error route paths start with a slash
defineRoute({ method: "GET", path: "hooks", handler: () => new Response() });

// @ts-expect-error "*" must be the final segment
defineRoute({ method: "GET", path: "/files/*/raw", handler: () => new Response() });

// @ts-expect-error parameters take a whole segment
defineRoute({ method: "GET", path: "/files/v:version", handler: () => new Response() });

// @ts-expect-error HEAD is not a route method
defineRoute({ method: "HEAD", path: "/files", handler: () => new Response() });

// @ts-expect-error a route handler returns a Response
defineRoute({ method: "GET", path: "/files", handler: () => "ok" });

declare const dynamicPath: string;

// @ts-expect-error route paths are string literals
defineRoute({ method: "GET", path: dynamicPath, handler: () => new Response() });

const envRoute = defineRoute({
  method: "GET",
  path: "/status",
  env: { STATUS_TOKEN: secret() },
  handler: ({ env }) => new Response(String(env.STATUS_TOKEN.reveal().length)),
});

export const withEnv = createReintersectApp({ name: "Hooks", env: { STATUS_TOKEN: secret() } })
  .addRoute(issueHook)
  .addRoute(envRoute);

export const fetchWithEnv: FetchHandler = withEnv.fetch;

// @ts-expect-error the app's env does not declare STATUS_TOKEN
createReintersectApp({ name: "Hooks" }).addRoute(envRoute);

// @ts-expect-error the same method and path cannot be added twice
withEnv.addRoute(issueHook);

const scopedRoute = defineRoute({
  method: "POST",
  path: "/sync",
  scopes: ["notifications:write", "blocks:write"],
  blocks: { GoNoGo },
  handler: async ({ reintersect }) => {
    const client = reintersect.forInstall("inst_1");

    await client.notifications.send({ memberId: "member_1", text: "Synced" });
    await client.blocks.insert(GoNoGo, { conversationId: "conv_1", props: { title: "Ship" } });
    return new Response(null, { status: 204 });
  },
});

defineRoute({
  method: "POST",
  path: "/sync",
  handler: async ({ reintersect }) => {
    // @ts-expect-error a route without scopes cannot send notifications
    await reintersect.forInstall("inst_1").notifications.send({ memberId: "m", text: "t" });
    return new Response();
  },
});

const notifier = defineMessageAction(
  "notify",
  { label: "Notify", scopes: ["notifications:write", "blocks:write"] },
  () => undefined,
);

export const widening = createReintersectApp({ name: "Sync" })
  .addBlock(GoNoGo)
  .addRoute(scopedRoute);

export type WideningCheck = Expect<
  Equal<typeof widening.fetch, RoutesWidenNothing<"notifications:write" | "blocks:write">>
>;

export const covered = widening.addMessageAction(notifier);

export type CoveredCheck = Expect<Equal<typeof covered.fetch, FetchHandler>>;

export const missingBlock = createReintersectApp({ name: "Sync" })
  .addMessageAction(notifier)
  .addRoute(scopedRoute);

// @ts-expect-error the route inserts GoNoGo, which the app does not include
export const missingBlockFetch: FetchHandler = missingBlock.fetch;

const mcp = (request: Request) => new Response(request.url);

export const withMcp = createReintersectApp({ name: "Tools" }).addMcp(mcp, { auth: "reintersect" });

// @ts-expect-error an app serves one MCP server
withMcp.addMcp(mcp, { auth: "none" });

// @ts-expect-error addMcp needs an explicit auth mode
createReintersectApp({ name: "Tools" }).addMcp(mcp);

createReintersectApp({ name: "Tools" }).addMcp(
  { fetch: (request: Request) => new Response(request.url) },
  { auth: "oauth" },
);

// @ts-expect-error "*" already provides params.rest
defineRoute({ method: "GET", path: "/a/:rest/*", handler: () => new Response() });

export type ShapeCheck = Expect<
  Equal<ReturnType<typeof defineRoute<"GET", "/items/:id">>["~id"], "route:GET /items/:param">
>;

// @ts-expect-error MCP auth is oauth, reintersect or none
createReintersectApp({ name: "Tools" }).addMcp(mcp, { auth: "basic" });

const EffectCard = defineEffectBlock({
  type: "effect-card",
  props: Schema.Struct({}),
  state: Schema.Struct({}),
  initialState: {},
}).render(() => null);

// @ts-expect-error Effect pieces cannot join an app from @reintersect/sdk/app
createReintersectApp({ name: "Mixed" }).addBlock(EffectCard);

const effectRoute = defineEffectRoute({
  method: "GET",
  path: "/effect",
  handler: () => Effect.succeed(new Response("effect")),
});

// @ts-expect-error Effect routes cannot join an app from @reintersect/sdk/app
createReintersectApp({ name: "Mixed" }).addRoute(effectRoute);

export const zodRoute = defineRoute({
  method: "POST",
  path: "/forms/:formId",
  handler: async ({ params, request }) => {
    const body = z.object({ name: z.string() }).parse(await request.json());

    return Response.json({ form: params.formId, name: body.name });
  },
});
