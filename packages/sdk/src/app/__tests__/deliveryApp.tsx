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
} from "@reintersect/sdk/app";
import { Actions, Block, Button, ChoiceGroup, Paragraph, Text } from "@reintersect/sdk/components";
import { type } from "arktype";
import { Effect } from "effect";
import { z } from "zod";
import { signDelivery } from "#app/webhookSignature";

export const SIGNING_SECRET = `whsec_${btoa("0123456789abcdef0123456789abcdef")}`;

export const ENV = { REINTERSECT_APP_SIGNING_SECRET: SIGNING_SECRET, API_TOKEN: "tok" };

const status = z.enum(["open", "closed"]);

const teamConfig = z.object({ team: z.string() });

export const installs: Array<string> = [];

const close = defineAction(
  "close",
  {
    args: z.object({ reason: z.string() }),
    state: z.object({ status }),
    inputs: { vote: choice(["yes", "no"]) },
    env: { API_TOKEN: secret() },
    config: teamConfig,
  },
  async ({ actor, args, config, env, tallies }) => ({
    state: { status: "closed" },
    notice: `${args.reason} by ${actor?.name} for ${config.team} (${env.API_TOKEN.reveal().length}, ${tallies.vote.yes} yes)`,
  }),
);

const search = defineAction("search", { readOnly: true }, async ({ query }) => ({
  options: [{ value: "a", label: `A ${query}` }],
}));

const explode = defineAction("explode", {}, () => {
  throw new Error("database password is hunter2");
});

const loud = defineAction("loud", {}, () => ({ notice: "x".repeat(141) }));

const Ticket = defineBlock({
  type: "ticket",
  insertable: true,
  props: z.object({ title: z.string() }),
  state: z.object({ status }),
  initialState: { status: "open" },
  inputs: { vote: choice(["yes", "no"]) },
  actions: { close, search, explode, loud },
}).render((props, { actions, inputs, state }) => (
  <Block summary={`${props.title} is ${state.status}`}>
    <Text>{props.title}</Text>
    <ChoiceGroup input={inputs.vote} label="Vote" labels={{ yes: "Yes", no: "No" }} />
    <Actions>
      <Button label="Close" action={actions.close.with({ reason: "done" })} />
      <Button label="Explode" action={actions.explode} />
    </Actions>
  </Block>
));

const Card = defineBlock({
  type: "card",
  props: z.object({ id: z.string() }),
  state: z.object({}),
  initialState: {},
}).render((props) => (
  <Block summary={`Card ${props.id}`}>
    <Text>Card {props.id}</Text>
  </Block>
));

const ArkPoll = defineBlock({
  type: "ark-poll",
  props: type({ question: "string > 0" }),
  state: type({ closed: "boolean" }),
  initialState: { closed: false },
}).render((props, { state }) => (
  <Block summary={props.question}>
    <Text>{state.closed ? "Closed" : props.question}</Text>
  </Block>
));

const Unregistered = defineBlock({
  type: "unregistered",
  props: z.object({}),
  state: z.object({}),
  initialState: {},
}).render(() => <Block summary="Unregistered" />);

const Issue = defineReference("issue", {
  patterns: { issue: "https://tickets.example.com/:id" },
  block: Card,
  resolve: ({ params }) => {
    if (params.id === "boom") throw new Error("upstream token rei_secret");
    return params.id === "404"
      ? { access: "notFound" as const }
      : {
          externalId: params.id,
          title: `Ticket ${params.id}`,
          updatedAt: new Date("2026-10-04T10:00:00Z"),
          block: { props: { id: params.id } },
        };
  },
  search: async ({ limit, query }) =>
    Array.from({ length: limit + 2 }, (_, index) => ({
      url: `https://tickets.example.com/${index}`,
      title: `${query} ${index}`,
    })),
});

const OnInstalled = defineEvent("app.installed", ({ config, version }) => {
  installs.push(`v${version} ${JSON.stringify(config)}`);
});

export const app = createReintersectApp({
  name: "Tickets",
  env: { API_TOKEN: secret() },
  installConfig: teamConfig,
})
  .addBlock(Ticket)
  .addBlock(Card)
  .addBlock(ArkPoll)
  .addReference(Issue)
  .addEvent(OnInstalled)
  .addMessageAction(
    defineMessageAction("create-ticket", { label: "Create ticket" }, async ({ message }) => ({
      visibility: "public",
      block: Ticket.insert({ title: message.text }),
    })),
  )
  .addMessageAction(
    defineMessageAction("thanks", { label: "Thanks" }, async () => ({
      visibility: "private",
      content: <Paragraph>Thanks!</Paragraph>,
    })),
  )
  .addMessageAction(
    defineMessageAction("noted", { label: "Note" }, async ({ message }) => ({
      notice: { tone: "success", text: `Noted ${message.text}` },
    })),
  )
  .addMessageAction(
    defineMessageAction("plain", { label: "Plain" }, async ({ message }) => ({
      visibility: "public",
      block: <Ticket title={message.text} />,
    })),
  )
  .addMessageAction(
    defineMessageAction("orphan", { label: "Orphan" }, async () => ({
      visibility: "public",
      block: <Unregistered />,
    })),
  )
  .addMessageAction(defineMessageAction("silent", { label: "Silent" }, () => undefined))
  .addMessageAction(defineMessageAction("later", { label: "Later" }, ({ defer }) => defer()))
  .addMessageAction(
    defineMessageAction(
      "summarize",
      { label: "Summarize", context: "conversation" },
      ({ context, surface }) => {
        const messages =
          context.level === "conversation"
            ? (context.conversation?.messages ?? context.surrounding ?? [])
            : [];

        return {
          visibility: "private",
          content: <Paragraph>{`${messages.length} messages in ${surface.kind}`}</Paragraph>,
        };
      },
    ),
  )
  .addCommand(
    defineCommand(
      "deploy",
      {
        description: "Deploy a service",
        options: {
          service: type("string").describe("Service"),
          env: choice({ prod: "Production", staging: "Staging" }, { description: "Environment" }),
        },
      },
      ({ options }) => ({
        visibility: "private",
        content: (
          <Paragraph>
            Deploying {options.service} to {options.env}
          </Paragraph>
        ),
        notice: "Queued",
      }),
    ),
  );

export const envelope = (deliveryType: string, data: unknown, config: unknown) => ({
  id: "dlv_1",
  type: deliveryType,
  timestamp: new Date().toISOString(),
  app: { id: "app_1", slug: "tickets", version: 1 },
  install: {
    id: "inst_1",
    workspaceId: "ws_1",
    kind: "workspace",
    ...(config === undefined ? {} : { config }),
  },
  installToken: {
    token: "reiapp_token",
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  },
  actor: { memberId: "member_1", name: "Ada" },
  locale: "en",
  timeZone: "UTC",
  data,
});

export interface DeliverOptions {
  readonly webhookId?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly env?: Readonly<Record<string, string>>;
  readonly secret?: string;
  readonly config?: unknown;
}

export const deliver = async (
  deliveryType: string,
  data: unknown,
  options: DeliverOptions = {},
) => {
  const body = JSON.stringify(
    envelope(deliveryType, data, "config" in options ? options.config : { team: "acme" }),
  );
  const timestamp = Math.floor(Date.now() / 1000);
  const webhookId = options.webhookId ?? `msg_${Math.random().toString(36).slice(2)}`;
  const signature = await Effect.runPromise(
    signDelivery({ secret: options.secret ?? SIGNING_SECRET, webhookId, timestamp, body }),
  );
  const response = await app.fetch(
    new Request("https://tickets.example.com/reintersect", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "webhook-id": webhookId,
        "webhook-timestamp": String(timestamp),
        "webhook-signature": signature,
        ...options.headers,
      },
    }),
    options.env ?? ENV,
  );
  const text = await response.text();

  return {
    status: response.status,
    body: (text.length === 0 ? {} : JSON.parse(text)) as Record<string, unknown>,
  };
};

export const deliveredTicket = (state: unknown = { status: "open" }) => ({
  id: "blk_1",
  type: "ticket",
  props: { title: "Printer" },
  state,
  revision: 3,
});
