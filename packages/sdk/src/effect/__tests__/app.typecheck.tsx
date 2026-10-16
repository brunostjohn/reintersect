// @effect-diagnostics missingEffectError:off
import type { HttpServer } from "@effect/platform/HttpServer";
import type { Equal, Expect } from "#app/__tests__/expect";
import type { FetchHandler } from "#app/appTypes";
import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { Block } from "@reintersect/sdk/components";
import {
  circle,
  createReintersectApp,
  defineAction,
  defineBlock,
  defineCommand,
  defineEvent,
  defineMessageAction,
  provide,
  ReintersectApp,
  secret,
} from "@reintersect/sdk/effect/app";
import { Context, Effect, Layer, type Redacted, Ref, Schema } from "effect";
import { z } from "zod";
import {
  Announce,
  app,
  Card,
  Deployments,
  deploymentsLayer,
  Launch,
  OnInstalled,
  Release,
  TeamConfig,
} from "./fixtures";

const DeploymentsLive = Layer.unwrapEffect(
  Effect.map(Ref.make<ReadonlyArray<string>>([]), deploymentsLayer),
);

export type LaunchServices = Expect<Equal<(typeof Launch)["~services"], Deployments>>;
export type CardServices = Expect<Equal<(typeof Card)["~services"], never>>;
export type AppServices = Expect<Equal<(typeof app)["~services"], Deployments>>;

const references = createReintersectApp({ name: "References" })
  .addBlock(Card)
  .addReference(Release);

export type ReferenceServices = Expect<Equal<(typeof references)["~services"], Deployments>>;

const events = createReintersectApp({ name: "Events", installConfig: TeamConfig }).addEvent(
  OnInstalled,
);

export type EventServices = Expect<Equal<(typeof events)["~services"], Deployments>>;

const Notify = defineMessageAction("notify", { label: "Notify" }, function* ({ message }) {
  const { owner } = yield* Deployments;
  return { notice: `${owner} saw ${message.text}` };
});

const messages = createReintersectApp({ name: "Messages" })
  .addMessageAction(Notify)
  .addMessageAction(Announce);

export type MessageActionServices = Expect<Equal<(typeof messages)["~services"], Deployments>>;

class Ledger extends Context.Tag("Ledger")<Ledger, { readonly total: Effect.Effect<number> }>() {}

const Tally = defineCommand(
  "tally",
  {
    description: "Count the ledger",
    options: Schema.Struct({ team: circle({ description: "Team" }) }),
  },
  function* ({ defer, options }) {
    const name: string = options.team.name;

    return yield* defer(
      Effect.map(
        Effect.flatMap(Ledger, (ledger) => ledger.total),
        (total) => ({ visibility: "private" as const, notice: `${name}: ${total}` }),
      ),
    );
  },
);

const commands = createReintersectApp({ name: "Commands" }).addCommand(Tally);

export type DeferredServices = Expect<Equal<(typeof commands)["~services"], Ledger>>;

// @ts-expect-error the deferred answer still needs Ledger
export const unprovidedCommand: FetchHandler = commands.fetch;

export const handler: FetchHandler = provide(app, DeploymentsLive).fetch;

// @ts-expect-error the app still needs Deployments
export const unprovided: FetchHandler = app.fetch;

class Region extends Context.Tag("Region")<Region, string>() {}

const Regional = Layer.effect(
  Deployments,
  Effect.map(Region, (region) => ({
    owner: region,
    promote: (environment: string) => Effect.succeed(environment),
    record: () => Effect.void,
  })),
);

const regional = provide(app, Regional);

export type RegionalServices = Expect<Equal<(typeof regional)["~services"], Region>>;

// @ts-expect-error Region is still required
export const regionalFetch: FetchHandler = regional.fetch;

export const regionalReady: FetchHandler = provide(regional, Layer.succeed(Region, "eu")).fetch;

defineAction(
  "env-types",
  { env: { TOKEN: secret(), PORT: Schema.NumberFromString } },
  ({ env }) => {
    const _token: Expect<Equal<typeof env.TOKEN, Redacted.Redacted<string>>> = true;
    const _port: Expect<Equal<typeof env.PORT, number>> = true;
    return Effect.void;
  },
);

defineAction(
  "env-not-a-string",
  {
    // @ts-expect-error env values arrive as strings
    env: { PORT: Schema.Number },
  },
  () => Effect.void,
);

defineAction("no-config", {}, ({ config }) => {
  // @ts-expect-error this action declares no config
  config.team;
  return Effect.void;
});

defineBlock({
  type: "standard-schema",
  // @ts-expect-error the Effect entry takes Effect Schema
  props: z.object({ title: z.string() }),
  state: Schema.Struct({}),
  initialState: {},
});

const installedFailure = defineEvent("app.installed", function* ({ version }) {
  yield* Effect.fail(`v${version}`);
});

export type InferredEventErrors = Expect<Equal<(typeof installedFailure)["~errors"], string>>;

// @ts-expect-error Launch reads env and install config this app does not declare
createReintersectApp({ name: "Bare" }).addBlock(Launch);

export const insert = Launch.insert(
  { title: "Spring" },
  { state: { status: "shipped", shippedAt: new Date() } },
);

const Ready = defineBlock({
  type: "ready",
  props: Schema.Struct({}),
  state: Schema.Struct({}),
  initialState: {},
}).render(() => <Block summary="Ready" />);

const ready = createReintersectApp({ name: "Ready" }).addBlock(Ready);

const incomplete = createReintersectApp({ name: "Incomplete" }).addReference(Release);

const Health = HttpLayerRouter.add("GET", "/health", HttpServerResponse.text("ok"));

const Server = HttpLayerRouter.serve(
  Layer.mergeAll(ReintersectApp.layer(ready, { path: "/reintersect" }), Health),
);

export type ServerNeedsOnlyHttpServer = Expect<
  Equal<Layer.Layer.Context<typeof Server>, HttpServer>
>;

// @ts-expect-error the Effect router layer rejects an incomplete app
ReintersectApp.layer(incomplete);

const ServerWithServices = HttpLayerRouter.serve(ReintersectApp.layer(app));

export type ServicesFlowIntoTheLayer = Expect<
  Equal<Layer.Layer.Context<typeof ServerWithServices>, HttpServer | Deployments>
>;

const Provided = ServerWithServices.pipe(Layer.provide(DeploymentsLive));

export type ProvidedLeavesHttpServer = Expect<
  Equal<Layer.Layer.Context<typeof Provided>, HttpServer>
>;

const ProvidedApp = HttpLayerRouter.serve(ReintersectApp.layer(provide(app, DeploymentsLive)));

export type ProvidedAppNeedsOnlyHttpServer = Expect<
  Equal<Layer.Layer.Context<typeof ProvidedApp>, HttpServer>
>;

export const RunServer = Layer.launch(Provided).pipe(Effect.asVoid);
