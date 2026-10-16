import { Actions, Block, Button, Text } from "@reintersect/sdk/components";
import {
  createReintersectApp,
  defineAction,
  defineBlock,
  defineEvent,
} from "@reintersect/sdk/effect/app";
import { Clock, Context, Effect, Layer, Schema } from "effect";

export class DeployFailed extends Schema.TaggedError<DeployFailed>()("DeployFailed", {
  reason: Schema.String,
}) {}

export class Deployments extends Context.Tag("Deployments")<
  Deployments,
  { readonly promote: (environment: string) => Effect.Effect<string, DeployFailed> }
>() {}

export const DeploymentsTest = Layer.succeed(Deployments, {
  promote: (environment) =>
    environment === "production"
      ? Effect.succeed("https://production.example.com")
      : Effect.fail(new DeployFailed({ reason: "staging is frozen" })),
});

const ReleaseState = Schema.Struct({
  status: Schema.Literal("open", "shipped"),
  url: Schema.optional(Schema.String),
  shippedAt: Schema.optional(Schema.DateFromString),
});

const promote = defineAction(
  "promote",
  {
    args: Schema.Struct({ environment: Schema.Literal("staging", "production") }),
    state: ReleaseState,
    scopes: ["notifications:write"],
  },
  function* ({ args, reintersect }) {
    const deployments = yield* Deployments;
    const url = yield* deployments.promote(args.environment);

    yield* Effect.orDie(
      reintersect.notifications.send({ memberId: "member_grace", text: `Live at ${url}` }),
    );
    return { state: { status: "shipped" as const, url } };
  },
);

export const Release = defineBlock({
  type: "release",
  staleAfter: 60,
  props: Schema.Struct({ title: Schema.String }),
  state: ReleaseState,
  initialState: { status: "open" },
  actions: { promote },
}).render(function* (props, { actions, state }) {
  const now = yield* Clock.currentTimeMillis;

  return (
    <Block summary={`${props.title} is ${state.status}`}>
      <Text>{`Rendered at ${new Date(now).toISOString()}`}</Text>
      <Text>
        {state.shippedAt === undefined ? "Not shipped" : `Shipped ${state.shippedAt.toISOString()}`}
      </Text>
      <Actions>
        <Button label="Promote" action={actions.promote.with({ environment: "production" })} />
      </Actions>
    </Block>
  );
});

const OnRecap = defineEvent(
  "call.recapReady",
  { scopes: ["blocks:write"], blocks: { Release } },
  ({ call, reintersect }) =>
    Effect.orDie(
      Effect.asVoid(
        reintersect.blocks.update(Release, call.id, {
          state: { status: "shipped", shippedAt: new Date("2026-10-05T12:00:00Z") },
        }),
      ),
    ),
);

export const releases = createReintersectApp({ name: "Releases" })
  .addBlock(Release)
  .addEvent(OnRecap);
