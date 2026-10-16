import {
  choice,
  defineAction,
  defineBlock,
  defineReference,
  log,
  secret,
} from "@reintersect/sdk/app";
import {
  Actions,
  Block,
  Button,
  ChoiceGroup,
  DateTimePicker,
  Form,
  Section,
  Text,
} from "@reintersect/sdk/components";
import { type } from "arktype";
import { z } from "zod";

export const launchStatus = z.enum(["open", "shipped", "aborted"]);

export const vercelEnv = { VERCEL_TOKEN: secret(), REGION: z.string() };

export const teamConfig = z.object({ team: z.string() });

export const promote = defineAction(
  "promote",
  {
    args: z.object({ environment: z.enum(["staging", "production"]) }),
    state: z.object({ status: launchStatus }),
    destructive: true,
    scopes: ["notifications:write"],
    env: vercelEnv,
    config: teamConfig,
  },
  async ({ args, state, reintersect, env, config, actor }) => {
    await fetch(
      `https://api.vercel.com/v13/deployments?teamId=${config.team}&region=${env.REGION}`,
      {
        headers: { authorization: `Bearer ${env.VERCEL_TOKEN.reveal()}` },
      },
    );
    log.info("promoting", { team: config.team, region: env.REGION });
    await reintersect.notifications.send({
      memberId: actor?.memberId ?? "member",
      text: `Shipped to ${args.environment}`,
    });
    return state.status === "open"
      ? { state: { status: "shipped" } }
      : { notice: "Already closed" };
  },
);

export const abort = defineAction(
  "abort",
  { state: z.object({ status: launchStatus }) },
  async () => ({ state: { status: "aborted" } }),
);

export const ship = defineAction(
  "ship",
  {
    args: z.object({ note: z.string() }),
    destructive: true,
    state: z.object({ status: launchStatus }),
    inputs: { verdict: choice(["go", "nogo"]) },
  },
  ({ args, tallies }) => {
    const go: number = tallies.verdict.go;
    return go > tallies.verdict.nogo
      ? { state: { status: "shipped" } }
      : { notice: `Not enough votes for ${args.note}` };
  },
);

export const setDeadline = defineAction(
  "set-deadline",
  {
    input: z.object({ deadline: z.iso.datetime(), notify: z.boolean() }),
    state: z.object({ deadline: z.string().optional() }),
  },
  async ({ input }) => ({ state: { deadline: input.deadline } }),
);

export const createIssue = defineAction(
  "create-issue",
  { args: z.object({ title: z.string() }), scopes: ["replies:write"] },
  async () => ({ notice: "Issue created" }),
);

export const GoNoGo = defineBlock({
  type: "go-no-go",
  title: "Go / no-go",
  insertable: true,
  props: z.object({ title: z.string(), owner: z.string().optional() }),
  state: z.object({ status: launchStatus, deadline: z.string().optional() }),
  initialState: { status: "open" },
  inputs: { verdict: choice(["go", "nogo"]) },
  sections: ["settings"],
  actions: { promote, abort, ship, setDeadline },
}).render(async (props, { state, actions, inputs, sections }) => (
  <Block summary={`${props.title}: ${state.status}`}>
    <Text>{props.title}</Text>
    <ChoiceGroup input={inputs.verdict} label="Verdict" labels={{ go: "Go", nogo: "No go" }} />
    <Section handle={sections.settings} title="Settings">
      <Form action={actions.setDeadline} submitLabel="Save">
        {(fields) => <DateTimePicker field={fields.deadline} label="Deadline" />}
      </Form>
    </Section>
    <Actions>
      <Button
        label="Promote"
        icon="rocket"
        action={actions.promote.with({ environment: "production" })}
        confirm={{ title: "Promote to production?" }}
      />
      <Button label="Abort" action={actions.abort} />
      <Button type="toggle" label="Settings" section={sections.settings} />
    </Actions>
  </Block>
));

export const Poll = defineBlock({
  type: "poll",
  props: type({ question: "string" }),
  state: type({ status: "'open' | 'shipped' | 'aborted'", closedAt: "string | null" }),
  initialState: { status: "open", closedAt: null },
  inputs: { answer: choice(["yes", "no", "maybe"]) },
  actions: { abort },
}).render(async (props, { inputs }) => (
  <Block summary={props.question}>
    <ChoiceGroup
      input={inputs.answer}
      label={props.question}
      labels={{ yes: "Yes", no: "No", maybe: "Maybe" }}
    />
  </Block>
));

export const DeploymentCard = defineBlock({
  type: "deployment-card",
  props: z.object({ url: z.url(), state: z.enum(["ready", "building", "error"]) }),
  state: z.object({}),
  initialState: {},
}).render(async (props) => (
  <Block summary={`Deployment ${props.state}`}>
    <Text>{props.url}</Text>
  </Block>
));

export const Deployment = defineReference("deployment", {
  patterns: { deployment: "https://vercel.com/:team/:project/:deploymentId" },
  block: DeploymentCard,
  env: { VERCEL_TOKEN: secret() },
  config: teamConfig,
  resolve: async ({ params, env, config }) => ({
    externalId: params.deploymentId,
    subtitle: `${config.team} via ${env.VERCEL_TOKEN.reveal().length > 0 ? "token" : "anonymous"}`,
    title: `${params.project} deployment`,
    block: { props: { url: `https://vercel.com/${params.team}`, state: "ready" } },
  }),
  search: async ({ query }) => [
    { title: `Deployments matching ${query}`, url: "https://vercel.com/acme/web/dpl_1" },
  ],
});
