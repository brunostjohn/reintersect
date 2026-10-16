import type { InstallSession } from "#app/handlerClient";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  createReintersectApp as createAsyncApp,
  defineRoute as defineAsyncRoute,
} from "@reintersect/sdk/app";
import {
  createReintersectApp,
  defineReference,
  defineRoute,
  provide,
  ReintersectApp,
  secret,
} from "@reintersect/sdk/effect/app";
import { ConfigProvider, Effect, Layer, Redacted, Ref, Schema } from "effect";
import {
  HandlerClients,
  makeHandlerClient,
  respondWithSession,
  updateWithSession,
} from "#app/handlerClient";
import { HOSTED_VARIABLE } from "#app/installSession";
import { ENV, signedRequest } from "./delivery";
import { Card, DeployFailed, Deployments, deploymentsLayer } from "./fixtures";

const promoteRoute = defineRoute({
  method: "POST",
  path: "/promote/:environment",
  env: { API_TOKEN: secret() },
  handler: function* ({ env, params, reintersect }) {
    const deployments = yield* Deployments;
    const url = yield* deployments.promote(params.environment);
    const client = reintersect.forInstall("inst_4");

    yield* deployments.record(`promoted ${params.environment}`);
    return Response.json({
      url,
      tokenLength: Redacted.value(env.API_TOKEN).length,
      marker: Reflect.get(client, "marker"),
    });
  },
});

const failing = defineRoute({
  method: "GET",
  path: "/fail",
  handler: () => Effect.fail(new DeployFailed({ reason: "registry down" })),
});

const app = createReintersectApp({
  name: "Launches",
  env: { API_TOKEN: secret(), RETRIES: Schema.NumberFromString },
})
  .addRoute(promoteRoute)
  .addRoute(failing)
  .addMcp(() => new Response("mcp ok"), { auth: "none" });

const read = (response: Response) =>
  Effect.promise(async () => ({ status: response.status, text: await response.text() }));

describe("Effect app routes", () => {
  it.effect(
    "runs generator routes with services, Redacted env and an Effect forInstall client",
    () =>
      Effect.gen(function* () {
        const log = yield* Ref.make<ReadonlyArray<string>>([]);
        const sessions: Array<InstallSession> = [];
        const clients = Layer.succeed(HandlerClients, {
          promise: makeHandlerClient,
          effect: (session: InstallSession) => {
            sessions.push(session);
            return { marker: `effect client for ${session.installId}` };
          },
          respond: respondWithSession,
          update: updateWithSession,
        });
        const { fetch } = provide(app, Layer.merge(deploymentsLayer(log), clients));
        const response = yield* Effect.promise(() =>
          fetch(
            new Request("https://launches.reintersect.app/promote/staging", { method: "POST" }),
            { ...ENV, [HOSTED_VARIABLE]: "1" },
          ),
        );

        expect(yield* Effect.promise(() => response.json())).toEqual({
          url: "https://staging.example.com",
          tokenLength: 3,
          marker: "effect client for inst_4",
        });
        expect(sessions[0]?.auth._tag).toBe("Hosted");
        expect(yield* Ref.get(log)).toEqual(["promoted staging"]);
      }),
  );

  it.effect("turns declared route failures into generic handler failures", () =>
    Effect.gen(function* () {
      const log = yield* Ref.make<ReadonlyArray<string>>([]);
      const { fetch } = provide(app, deploymentsLayer(log));
      const response = yield* Effect.promise(() =>
        fetch(new Request("https://launches.reintersect.app/fail"), ENV),
      );
      const { status, text } = yield* read(response);

      expect(status).toBe(500);
      expect(text).not.toContain("registry down");
    }),
  );

  it.scoped("mounts routes and MCP beside the delivery path in an HttpLayerRouter", () =>
    Effect.gen(function* () {
      const log = yield* Ref.make<ReadonlyArray<string>>([]);
      const { dispose, handler } = HttpLayerRouter.toWebHandler(
        Layer.mergeAll(
          ReintersectApp.layer(app, { path: "/hooks/reintersect" }),
          deploymentsLayer(log),
          Layer.setConfigProvider(ConfigProvider.fromJson(ENV)),
        ),
        { disableLogger: true },
      );
      yield* Effect.addFinalizer(() => Effect.promise(dispose));

      const route = yield* Effect.promise(() =>
        handler(new Request("https://example.com/hooks/promote/production", { method: "POST" })),
      );
      const mcp = yield* Effect.promise(() =>
        handler(new Request("https://example.com/hooks/mcp", { method: "POST", body: "{}" })),
      );
      const outside = yield* Effect.promise(() =>
        handler(new Request("https://example.com/promote/x")),
      );

      expect(yield* Effect.promise(() => route.json())).toMatchObject({
        url: "https://production.example.com",
      });
      expect(yield* read(mcp)).toEqual({ status: 200, text: "mcp ok" });
      expect(outside.status).toBe(404);
    }),
  );

  it.scoped("mounts methods that share a route shape on one HttpLayerRouter path", () =>
    Effect.gen(function* () {
      const items = createReintersectApp({ name: "Items" })
        .addRoute(
          defineRoute({
            method: "GET",
            path: "/items/:id",
            handler: ({ params }) => Effect.succeed(new Response(`get ${params.id}`)),
          }),
        )
        .addRoute(
          defineRoute({
            method: "PATCH",
            path: "/items/:itemId",
            handler: ({ params }) => Effect.succeed(new Response(`patch ${params.itemId}`)),
          }),
        );
      const { dispose, handler } = HttpLayerRouter.toWebHandler(
        Layer.mergeAll(
          ReintersectApp.layer(items),
          Layer.setConfigProvider(ConfigProvider.fromJson(ENV)),
        ),
        { disableLogger: true },
      );
      yield* Effect.addFinalizer(() => Effect.promise(dispose));

      const text = (method: string) =>
        Effect.promise(async () =>
          (await handler(new Request("https://example.com/items/7", { method }))).text(),
        );

      expect(yield* text("GET")).toBe("get 7");
      expect(yield* text("PATCH")).toBe("patch 7");
    }),
  );

  it.effect("isolates a defect in one reference.resolve item from the rest of the batch", () =>
    Effect.gen(function* () {
      const tickets = createReintersectApp({ name: "Tickets" }).addReference(
        defineReference("ticket", {
          patterns: { ticket: "https://tickets.example.com/:id" },
          resolve: ({ params }) =>
            params.id === "boom"
              ? Effect.die(new Error("upstream token rei_secret"))
              : Effect.succeed({ externalId: params.id, title: `Ticket ${params.id}` }),
        }),
      );
      const item = (id: string) => ({
        kind: "ticket",
        patternId: "ticket",
        params: { id },
        url: `https://tickets.example.com/${id}`,
      });
      const request = yield* signedRequest("reference.resolve", {
        items: [item("boom"), item("8")],
      });
      const response = yield* Effect.promise(() => tickets.fetch(request, ENV));
      const body = yield* Effect.promise(() => response.json());

      expect(body).toMatchObject({
        items: [
          { url: "https://tickets.example.com/boom", access: "unavailable" },
          { url: "https://tickets.example.com/8", access: "granted" },
        ],
      });
      expect(JSON.stringify(body)).not.toContain("rei_secret");
    }),
  );

  it("refuses to mix pieces from the two entries", () => {
    const asyncRoute = defineAsyncRoute({
      method: "GET",
      path: "/x",
      handler: () => new Response(),
    });
    const addToEffect = Reflect.get(createReintersectApp({ name: "Effect" }), "addRoute") as (
      route: unknown,
    ) => unknown;
    const addToAsync = Reflect.get(createAsyncApp({ name: "Async" }), "addBlock") as (
      block: unknown,
    ) => unknown;

    expect(() => addToEffect(asyncRoute)).toThrow(/@reintersect\/sdk\/effect\/app/u);
    expect(() => addToAsync(Card)).toThrow(/comes from @reintersect\/sdk\/app/u);
  });
});
