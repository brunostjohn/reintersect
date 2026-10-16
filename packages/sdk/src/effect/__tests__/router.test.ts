import type { InvocationRespondPayload } from "#client/inputTypes";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  createReintersectApp,
  defineCommand,
  provide,
  ReintersectApp,
} from "@reintersect/sdk/effect/app";
import { ConfigProvider, Context, Deferred, Effect, Layer, Ref, Schedule } from "effect";
import { INVOCATION, messageActionRunData } from "#app/__tests__/invocationData";
import {
  HandlerClients,
  makeEffectHandlerClient,
  makeHandlerClient,
  updateWithSession,
} from "#app/handlerClient";
import { blockTreeIssues } from "#components/__tests__/blockValidator";
import { deliveredLaunch, ENV, signedRequest } from "./delivery";
import { app, Card, DeployFailed, Deployments, deploymentsLayer } from "./fixtures";

type Fetch = (request: Request, env?: unknown) => Promise<Response>;

const read = (response: Response) =>
  Effect.promise(async () => {
    const text = await response.text();

    return {
      status: response.status,
      body: (text.length === 0 ? {} : JSON.parse(text)) as Record<string, unknown>,
    };
  });

const deliverWith =
  (fetch: Fetch) =>
  (...args: Parameters<typeof signedRequest>) =>
    signedRequest(...args).pipe(
      Effect.flatMap((request) => Effect.promise(() => fetch(request, ENV))),
      Effect.flatMap(read),
    );

const providedApp = Effect.gen(function* () {
  const log = yield* Ref.make<ReadonlyArray<string>>([]);

  return { log, deliver: deliverWith(provide(app, deploymentsLayer(log)).fetch) };
});

const promoteWith = (tallies: unknown) => ({
  block: deliveredLaunch(),
  action: { name: "promote", args: { environment: "production" } },
  tallies,
  invocationId: "inv_1",
  interactionToken: "reiint_token",
});

describe("Effect app deliveries", () => {
  it.effect("renders a generator view with services, Effect components and decoded state", () =>
    Effect.gen(function* () {
      const { deliver } = yield* providedApp;
      const { body, status } = yield* deliver("block.render", {
        block: deliveredLaunch({ status: "shipped", shippedAt: "2026-10-04T10:00:00.000Z" }),
        mode: "interactive",
      });

      expect(status).toBe(200);
      expect(yield* blockTreeIssues(body.tree)).toBe("valid");
      expect(JSON.stringify(body.tree)).toContain("2026-10-04T10:00:00.000Z");
      expect(JSON.stringify(body.tree)).toContain("Grace");
      expect(body.actions).toEqual({
        a0: { name: "promote", args: { environment: "production" } },
      });
    }),
  );

  it.effect("runs a generator action with services, secrets and an encoded next state", () =>
    Effect.gen(function* () {
      const { deliver } = yield* providedApp;
      const { body, status } = yield* deliver(
        "block.action",
        promoteWith({ "i:verdict": { go: 2, nogo: 0 } }),
      );

      expect(status).toBe(200);
      expect(body).toMatchObject({
        state: { status: "shipped", shippedAt: "2026-10-04T10:00:00.000Z" },
        notice: {
          tone: "neutral",
          text: "https://production.example.com for acme (3, 3 retries, <redacted>)",
        },
        tree: { attrs: { summary: "Spring release is shipped" } },
      });
    }),
  );

  it.effect("answers a handler failure without its details", () =>
    Effect.gen(function* () {
      const { deliver } = yield* providedApp;
      const { body, status } = yield* deliver(
        "block.action",
        promoteWith({ "i:verdict": { go: 0, nogo: 1 } }),
      );

      expect(status).toBe(500);
      expect(body).toEqual({
        error: { code: "handler_failed", message: 'Action "promote" failed.' },
      });
      expect(JSON.stringify(body)).not.toContain("hunter2");
    }),
  );

  it.effect("inserts blocks with their encoded initial state", () =>
    Effect.gen(function* () {
      const { deliver } = yield* providedApp;
      const { body, status } = yield* deliver("block.insert", {
        type: "launch",
        props: { title: "Spring release" },
        target: { conversationId: "conv_1" },
      });

      expect(status).toBe(200);
      expect(body).toMatchObject({
        state: { status: "open" },
        tree: { attrs: { summary: "Spring release is open" } },
      });
    }),
  );

  it.effect("resolves references with services and encodes preview state", () =>
    Effect.gen(function* () {
      const { deliver } = yield* providedApp;
      const { body, status } = yield* deliver("reference.resolve", {
        items: [
          {
            kind: "release",
            patternId: "release",
            params: { id: "7" },
            url: "https://releases.example.com/7",
          },
          {
            kind: "release",
            patternId: "release",
            params: { id: "404" },
            url: "https://releases.example.com/404",
          },
        ],
      });
      const searched = yield* deliver("reference.search", {
        kind: "release",
        query: "spring",
        limit: 2,
      });

      expect(status).toBe(200);
      expect(body.items).toMatchObject([
        {
          access: "granted",
          externalId: "7",
          subtitle: "Owned by Grace",
          block: { tree: { attrs: { summary: "Card 7" } } },
        },
        { url: "https://releases.example.com/404", access: "notFound" },
      ]);
      expect(JSON.stringify(body.items)).toContain("Seen 2026-10-04T10:00:00.000Z");
      expect(searched.body).toEqual({
        items: [
          { url: "https://releases.example.com/0", title: "spring 0" },
          { url: "https://releases.example.com/1", title: "spring 1" },
        ],
      });
    }),
  );

  it.live("runs lifecycle events and their waitUntil effects", () =>
    Effect.gen(function* () {
      const { deliver, log } = yield* providedApp;
      const { status } = yield* deliver(
        "app.installed",
        { scopes: [], config: { team: "acme" }, version: 4 },
        { headers: { "reintersect-delivery": "lifecycle" } },
      );

      expect(status).toBe(200);
      const entries = yield* Ref.get(log).pipe(
        Effect.filterOrFail((logged) => logged.length === 2),
        Effect.retry(Schedule.spaced("5 millis")),
        Effect.timeout("1 second"),
      );

      expect(entries).toEqual(["installed v4 for acme", "after the response"]);
    }),
  );

  it.effect("renders message action answers through the Effect family", () =>
    Effect.gen(function* () {
      const { deliver } = yield* providedApp;
      const { body, status } = yield* deliver(
        "messageAction.run",
        messageActionRunData("announce", "v2"),
      );

      expect(status).toBe(200);
      expect(body).toMatchObject({ visibility: "public" });
      expect(JSON.stringify(body)).toContain("Grace");
    }),
  );

  it.effect("defers a command and answers through the install's responder", () =>
    Effect.gen(function* () {
      const log = yield* Ref.make<ReadonlyArray<string>>([]);
      const answered = yield* Deferred.make<InvocationRespondPayload>();

      const responder = Layer.succeed(HandlerClients, {
        promise: makeHandlerClient,
        effect: makeEffectHandlerClient,
        respond: (_session, input) => Deferred.succeed(answered, input),
        update: updateWithSession,
      });
      const { fetch } = provide(app, Layer.merge(deploymentsLayer(log), responder));
      const { body, status } = yield* deliverWith(fetch)("command.run", {
        command: "ship",
        options: { title: "Spring" },
        ...INVOCATION,
      });
      const { answer, interactionToken } = yield* Deferred.await(answered).pipe(
        Effect.timeout("1 second"),
      );

      expect(status).toBe(202);
      expect(body).toEqual({ visibility: "public" });
      expect(interactionToken).toBe("reiinv_1");
      expect(answer.visibility).toBe("public");
    }),
  );

  it.effect("defers privately by default and answers with the answer's own visibility", () =>
    Effect.gen(function* () {
      const answered = yield* Deferred.make<InvocationRespondPayload>();

      const queue = createReintersectApp({ name: "Queue" }).addCommand(
        defineCommand("peek", { description: "Peek at the queue" }, function* ({ defer }) {
          return yield* defer(
            Effect.succeed({ visibility: "public" as const, notice: "The queue is empty" }),
          );
        }),
      );
      const responder = Layer.succeed(HandlerClients, {
        promise: makeHandlerClient,
        effect: makeEffectHandlerClient,
        respond: (_session, input) => Deferred.succeed(answered, input),
        update: updateWithSession,
      });
      const { body, status } = yield* deliverWith(provide(queue, responder).fetch)("command.run", {
        command: "peek",
        options: {},
        ...INVOCATION,
      });
      const { answer } = yield* Deferred.await(answered).pipe(Effect.timeout("1 second"));

      expect(status).toBe(202);
      expect(body).toEqual({ visibility: "private" });
      expect(answer).toEqual({ visibility: "public", notice: "The queue is empty" });
    }),
  );

  it.effect("answers with a failure notice when the deferred Effect fails", () =>
    Effect.gen(function* () {
      const answered = yield* Deferred.make<InvocationRespondPayload>();

      const failing = Layer.succeed(Deployments, {
        owner: "Grace",
        promote: () => Effect.fail(new DeployFailed({ reason: "frozen" })),
        record: () => Effect.void,
      });
      const responder = Layer.succeed(HandlerClients, {
        promise: makeHandlerClient,
        effect: makeEffectHandlerClient,
        respond: (_session, input) => Deferred.succeed(answered, input),
        update: updateWithSession,
      });
      const { fetch } = provide(app, Layer.merge(failing, responder));
      const { status } = yield* deliverWith(fetch)("command.run", {
        command: "ship",
        options: { title: "Spring" },
        ...INVOCATION,
      });
      const { answer, interactionToken } = yield* Deferred.await(answered).pipe(
        Effect.timeout("1 second"),
      );

      expect(status).toBe(202);
      expect(interactionToken).toBe("reiinv_1");
      expect(answer).toEqual({
        visibility: "private",
        notice: {
          tone: "danger",
          text: "Couldn't finish this. Try again.",
        },
      });
    }),
  );

  it.effect("serves apps without services through their own fetch", () =>
    Effect.gen(function* () {
      const cards = createReintersectApp({ name: "Cards" }).addBlock(Card);
      const { body, status } = yield* deliverWith(cards.fetch)("block.render", {
        block: { id: "blk_2", type: "card", props: { id: "9" }, state: {}, revision: 1 },
        mode: "interactive",
      });

      expect(status).toBe(200);
      expect(body).toMatchObject({ tree: { attrs: { summary: "Card 9" } } });
    }),
  );

  it.effect("composes provided layers in order", () =>
    Effect.gen(function* () {
      class Region extends Context.Tag("Region")<Region, string>() {}
      const log = yield* Ref.make<ReadonlyArray<string>>([]);
      const regional = Layer.effect(
        Deployments,
        Effect.map(Region, (region) => ({
          owner: `Grace in ${region}`,
          promote: (environment: string) => Effect.succeed(`https://${environment}.${region}`),
          record: (entry: string) => Ref.update(log, (entries) => [...entries, entry]),
        })),
      );
      const { fetch } = provide(provide(app, regional), Layer.succeed(Region, "eu"));
      const { body } = yield* deliverWith(fetch)("block.render", {
        block: deliveredLaunch(),
        mode: "interactive",
      });

      expect(JSON.stringify(body.tree)).toContain("Owned by Grace in eu");
    }),
  );

  it.scoped("serves the same app as an HttpLayerRouter layer", () =>
    Effect.gen(function* () {
      const log = yield* Ref.make<ReadonlyArray<string>>([]);
      const { dispose, handler } = HttpLayerRouter.toWebHandler(
        Layer.mergeAll(
          ReintersectApp.layer(app),
          deploymentsLayer(log),
          Layer.setConfigProvider(ConfigProvider.fromJson(ENV)),
        ),
        { disableLogger: true },
      );
      yield* Effect.addFinalizer(() => Effect.promise(dispose));

      const { body, status } = yield* deliverWith((request) => handler(request))(
        "block.action",
        promoteWith({ "i:verdict": { go: 1, nogo: 0 } }),
      );
      const outside = yield* Effect.promise(() =>
        handler(new Request("https://launches.example.com/elsewhere", { method: "POST" })),
      );

      expect(status).toBe(200);
      expect(body).toMatchObject({
        state: { status: "shipped", shippedAt: "2026-10-04T10:00:00.000Z" },
      });
      expect(outside.status).toBe(404);
    }),
  );

  it.scoped("refuses a replayed action delivery when served as a layer", () =>
    Effect.gen(function* () {
      const log = yield* Ref.make<ReadonlyArray<string>>([]);
      const { dispose, handler } = HttpLayerRouter.toWebHandler(
        Layer.mergeAll(
          ReintersectApp.layer(app),
          deploymentsLayer(log),
          Layer.setConfigProvider(ConfigProvider.fromJson(ENV)),
        ),
        { disableLogger: true },
      );
      yield* Effect.addFinalizer(() => Effect.promise(dispose));

      const request = yield* signedRequest(
        "block.action",
        promoteWith({ "i:verdict": { go: 1, nogo: 0 } }),
      );
      const first = yield* Effect.promise(() => handler(request.clone())).pipe(
        Effect.flatMap(read),
      );
      const replayed = yield* Effect.promise(() => handler(request.clone())).pipe(
        Effect.flatMap(read),
      );

      expect(first.status).toBe(200);
      expect(replayed).toEqual({
        status: 400,
        body: {
          error: {
            code: "delivery_invalid",
            message: "The block.action delivery was already handled.",
          },
        },
      });
    }),
  );
});
