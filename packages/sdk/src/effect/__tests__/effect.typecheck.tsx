// @effect-diagnostics missingEffectError:off
import type { HttpLayerRouter } from "@effect/platform";
import type { Equal, Expect } from "#app/__tests__/expect";
import type { FetchHandler } from "#app/appTypes";
import type { ReintersectNotificationsSendError } from "#client/errorTypes";
import { Actions, Block, Button } from "@reintersect/sdk/components";
import {
  choice,
  createReintersectApp,
  defineAction,
  defineBlock,
  provide,
  ReintersectApp,
} from "@reintersect/sdk/effect/app";
import { Context, Effect, Layer, Schema } from "effect";

class DeployFailed extends Schema.TaggedError<DeployFailed>()("DeployFailed", {
  reason: Schema.String,
}) {}

class RateLimited extends Schema.TaggedError<RateLimited>()("RateLimited", {
  retryAfterSeconds: Schema.Number,
}) {}

class Vercel extends Context.Tag("Vercel")<
  Vercel,
  { readonly promote: (environment: string) => Effect.Effect<void, DeployFailed> }
>() {}

const Status = Schema.Literal("open", "shipped", "aborted");

const promote = defineAction(
  "promote",
  {
    args: Schema.Struct({ environment: Schema.Literal("staging", "production") }),
    state: Schema.Struct({ status: Status }),
    inputs: { verdict: choice(["go", "nogo"]) },
    destructive: true,
    scopes: ["notifications:write"],
  },
  function* ({ actor, args, reintersect, state, tallies }) {
    const _go: Expect<Equal<typeof tallies.verdict.go, number>> = true;
    if (state.status !== "open") {
      return { notice: "Already closed" };
    }
    if (tallies.verdict.nogo > tallies.verdict.go) {
      return yield* new DeployFailed({ reason: "More no-go than go" });
    }
    const vercel = yield* Vercel;
    yield* vercel.promote(args.environment);
    yield* reintersect.notifications
      .send({ memberId: actor?.memberId ?? "member", text: "Shipped" })
      .pipe(Effect.ignore);
    return { state: { status: "shipped" } };
  },
);

export type PromoteErrors = Expect<Equal<(typeof promote)["~errors"], DeployFailed>>;
export type PromoteServices = Expect<Equal<(typeof promote)["~services"], Vercel>>;

const rateLimited = defineAction(
  "rate-limited",
  { state: Schema.Struct({ status: Status }) },
  function* () {
    return yield* new RateLimited({ retryAfterSeconds: 30 });
  },
);

export type InferredErrors = Expect<Equal<(typeof rateLimited)["~errors"], RateLimited>>;

defineAction(
  "bad-state",
  { state: Schema.Struct({ status: Status }) },
  // @ts-expect-error returned state must satisfy the slice
  function* () {
    yield* Effect.void;
    return { state: { status: "closed" } };
  },
);

const unhandledClientError = defineAction(
  "unhandled-client-error",
  { scopes: ["notifications:write"] },
  ({ reintersect }) =>
    reintersect.notifications
      .send({ memberId: "member", text: "x" })
      .pipe(Effect.as({ notice: "ok" })),
);

export type InferredClientErrors = Expect<
  Equal<(typeof unhandledClientError)["~errors"], ReintersectNotificationsSendError>
>;

const abortPlain = defineAction(
  "abort",
  { state: Schema.Struct({ status: Status }) },
  ({ state }) =>
    Effect.succeed({
      state: { status: state.status === "open" ? ("aborted" as const) : state.status },
    }),
);

defineAction(
  "plain-widening",
  { state: Schema.Struct({ status: Status }) },
  // @ts-expect-error LIMITATION: Effect.succeed widens "aborted" to string without `as const`
  () => Effect.succeed({ state: { status: "aborted" } }),
);

export const fnTrap = defineAction(
  "fn-trap",
  { state: Schema.Struct({ status: Status }) },
  Effect.fn("fn-trap")(function* (context) {
    const _any: Expect<0 extends 1 & typeof context ? true : false> = true;
    return yield* new DeployFailed({ reason: context.anything.at.all });
  }),
);

const GoNoGo = defineBlock({
  type: "go-no-go",
  props: Schema.Struct({ title: Schema.String }),
  state: Schema.Struct({ status: Status, decidedAt: Schema.optional(Schema.DateFromString) }),
  initialState: { status: "open" },
  inputs: { verdict: choice(["go", "nogo"]) },
  actions: { promote, abort: abortPlain },
}).render(async (props, { actions, state }) => (
  <Block summary={`${props.title}: ${state.status}`}>
    <Actions>
      <Button
        label="Promote"
        action={actions.promote.with({ environment: "production" })}
        confirm={{ title: "Promote?" }}
      />
      <Button label="Abort" action={actions.abort} />
    </Actions>
  </Block>
));

defineBlock({
  type: "narrow",
  props: Schema.Struct({}),
  state: Schema.Struct({ status: Schema.Literal("open", "shipped") }),
  initialState: { status: "open" },
  // @ts-expect-error abort writes "aborted", which this block's status does not allow
  actions: { abort: abortPlain },
});

const unprovided = createReintersectApp({ name: "Launchpad" }).addBlock(GoNoGo);

// @ts-expect-error the Vercel service is still required
unprovided.fetch(new Request("https://example.com"));

const VercelLive = Layer.succeed(Vercel, { promote: () => Effect.void });

export const handler = provide(unprovided, VercelLive).fetch;

export type ProvidedFetch = Expect<Equal<typeof handler, FetchHandler>>;

export const routes = ReintersectApp.layer(unprovided, { path: "/reintersect" });

export type RoutesRequireVercel = Expect<
  Equal<
    Layer.Layer.Context<typeof routes>,
    HttpLayerRouter.HttpRouter | HttpLayerRouter.Request<"Requires", Vercel>
  >
>;
