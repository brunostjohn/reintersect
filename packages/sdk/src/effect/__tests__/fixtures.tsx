import { Actions, Block, Button, ChoiceGroup, Paragraph, Text } from "@reintersect/sdk/components";
import {
  choice,
  createReintersectApp,
  defineAction,
  defineBlock,
  defineCommand,
  defineEvent,
  defineMessageAction,
  defineReference,
  secret,
} from "@reintersect/sdk/effect/app";
import { Context, Effect, Layer, Redacted, Ref, Schema } from "effect";

export class DeployFailed extends Schema.TaggedError<DeployFailed>()("DeployFailed", {
  reason: Schema.String,
}) {}

export class Deployments extends Context.Tag("Deployments")<
  Deployments,
  {
    readonly owner: string;
    readonly promote: (environment: string) => Effect.Effect<string, DeployFailed>;
    readonly record: (entry: string) => Effect.Effect<void>;
  }
>() {}

export const deploymentsLayer = (log: Ref.Ref<ReadonlyArray<string>>) =>
  Layer.succeed(Deployments, {
    owner: "Grace",
    promote: (environment) => Effect.succeed(`https://${environment}.example.com`),
    record: (entry) => Ref.update(log, (entries) => [...entries, entry]),
  });

const Status = Schema.Literal("open", "shipped");

const LaunchState = Schema.Struct({
  status: Status,
  shippedAt: Schema.optional(Schema.DateFromString),
});

const launchEnv = { API_TOKEN: secret(), RETRIES: Schema.NumberFromString };

export const TeamConfig = Schema.Struct({ team: Schema.String });

const promote = defineAction(
  "promote",
  {
    args: Schema.Struct({ environment: Schema.Literal("staging", "production") }),
    state: LaunchState,
    inputs: { verdict: choice(["go", "nogo"], { anonymous: true }) },
    destructive: true,
    description: "Promote the release",
    env: launchEnv,
    config: TeamConfig,
  },
  function* ({ args, config, env, tallies }) {
    const deployments = yield* Deployments;

    if (tallies.verdict.nogo > tallies.verdict.go) {
      return yield* new DeployFailed({ reason: "hunter2 vetoed it" });
    }
    const url = yield* deployments.promote(args.environment);
    return {
      state: { status: "shipped", shippedAt: new Date("2026-10-04T10:00:00Z") },
      notice: `${url} for ${config.team} (${Redacted.value(env.API_TOKEN).length}, ${env.RETRIES} retries, ${String(env.API_TOKEN)})`,
    };
  },
);

const OwnerName = () => Effect.map(Deployments, ({ owner }) => owner);

export const Launch = defineBlock({
  type: "launch",
  title: "Launch",
  insertable: true,
  staleAfter: 300,
  props: Schema.Struct({ title: Schema.String }),
  state: LaunchState,
  initialState: { status: "open" },
  inputs: { verdict: choice(["go", "nogo"], { anonymous: true }) },
  actions: { promote },
}).render(function* (props, { actions, inputs, state }) {
  const { owner } = yield* Deployments;

  return (
    <Block summary={`${props.title} is ${state.status}`}>
      <Text>
        {state.shippedAt === undefined ? `Owned by ${owner}` : state.shippedAt.toISOString()}
      </Text>
      <Text>
        Reviewer <OwnerName />
      </Text>
      <ChoiceGroup input={inputs.verdict} label="Verdict" labels={{ go: "Go", nogo: "No go" }} />
      <Actions>
        <Button
          label="Promote"
          action={actions.promote.with({ environment: "production" })}
          confirm={{ title: "Promote?" }}
        />
      </Actions>
    </Block>
  );
});

export const Card = defineBlock({
  type: "card",
  props: Schema.Struct({ id: Schema.String }),
  state: Schema.Struct({ seenAt: Schema.optional(Schema.DateFromString) }),
  initialState: {},
}).render((props, { state }) => (
  <Block summary={`Card ${props.id}`}>
    <Text>{state.seenAt === undefined ? "Unseen" : `Seen ${state.seenAt.toISOString()}`}</Text>
  </Block>
));

export const Release = defineReference("release", {
  patterns: { release: "https://releases.example.com/:id" },
  block: Card,
  resolve: function* ({ params }) {
    const { owner } = yield* Deployments;

    if (params.id === "404") return { access: "notFound" };
    return {
      externalId: params.id,
      title: `Release ${params.id}`,
      subtitle: `Owned by ${owner}`,
      block: { props: { id: params.id }, state: { seenAt: new Date("2026-10-04T10:00:00Z") } },
    };
  },
  search: ({ limit, query }) =>
    Effect.succeed(
      Array.from({ length: limit }, (_, index) => ({
        url: `https://releases.example.com/${index}`,
        title: `${query} ${index}`,
      })),
    ),
});

export const OnInstalled = defineEvent(
  "app.installed",
  { config: TeamConfig },
  function* ({ config, version, waitUntil }) {
    const deployments = yield* Deployments;

    yield* deployments.record(`installed v${version} for ${config.team}`);
    yield* waitUntil(deployments.record("after the response"));
  },
);

export const Announce = defineMessageAction("announce", { label: "Announce" }, ({ message }) =>
  Effect.succeed({
    visibility: "public",
    content: (
      <Paragraph>
        Shipping {message.text} with <OwnerName />
      </Paragraph>
    ),
  }),
);

export const Ship = defineCommand(
  "ship",
  {
    description: "Ship a launch",
    options: Schema.Struct({ title: Schema.String.annotations({ description: "Launch title" }) }),
  },
  function* ({ defer, options }) {
    const deployments = yield* Deployments;

    return yield* defer(
      Effect.map(deployments.promote("production"), (url) => ({
        visibility: "public" as const,
        content: (
          <Paragraph>
            Shipped {options.title} to {url}
          </Paragraph>
        ),
      })),
      { visibility: "public" },
    );
  },
);

export const app = createReintersectApp({
  name: "Launches",
  env: launchEnv,
  installConfig: TeamConfig,
})
  .addBlock(Launch)
  .addBlock(Card)
  .addReference(Release)
  .addEvent(OnInstalled)
  .addMessageAction(Announce)
  .addCommand(Ship);
