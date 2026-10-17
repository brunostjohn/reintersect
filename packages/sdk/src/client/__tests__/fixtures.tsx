import {
  createReintersectApp,
  defineBlock,
  defineEvent,
  defineReference,
} from "@reintersect/sdk/app";
import { Block, Text } from "@reintersect/sdk/components";
import { defineBlock as defineEffectBlock } from "@reintersect/sdk/effect/app";
import { Schema } from "effect";
import { z } from "zod";

export const Launch = defineBlock({
  type: "launch",
  props: z.object({ title: z.string() }),
  state: z.object({ status: z.enum(["open", "shipped"]), owner: z.string().optional() }),
  initialState: { status: "open" },
}).render((props, { state }) => (
  <Block summary={`${props.title} is ${state.status}`}>
    <Text>{props.title}</Text>
  </Block>
));

export const Card = defineBlock({
  type: "card",
  props: z.object({ id: z.string() }),
  state: z.object({ seen: z.boolean() }),
  initialState: { seen: false },
}).render((props) => (
  <Block summary={`Card ${props.id}`}>
    <Text>{props.id}</Text>
  </Block>
));

export const Shipment = defineEffectBlock({
  type: "shipment",
  props: Schema.Struct({ title: Schema.String }),
  state: Schema.Struct({
    status: Schema.Literal("open", "shipped"),
    shippedAt: Schema.optional(Schema.DateFromString),
  }),
  initialState: { status: "open" },
}).render((props, { state }) => (
  <Block summary={`${props.title} is ${state.status}`}>
    <Text>{props.title}</Text>
  </Block>
));

export const Ticket = defineReference("ticket", {
  patterns: { ticket: "https://tickets.example.com/:id" },
  resolve: async ({ params }) => ({ externalId: params.id, title: `Ticket ${params.id}` }),
});

const Pusher = defineEvent(
  "app.installed",
  {
    scopes: ["blocks:write", "references:write", "notifications:write", "replies:write"],
    blocks: { Launch },
  },
  async () => undefined,
);

export const pushApp = createReintersectApp({ name: "Pusher" })
  .addBlock(Launch)
  .addReference(Ticket)
  .addEvent(Pusher);

const Indexer = defineEvent(
  "app.installed",
  { scopes: ["search:write", "memories:write"] },
  async () => undefined,
);

export const knowledgeApp = createReintersectApp({ name: "Indexer" })
  .addReference(Ticket)
  .addEvent(Indexer);

export const readerApp = createReintersectApp({ name: "Reader" }).addBlock(Launch);

export const selfHostedApp = createReintersectApp({
  name: "Self",
  hosting: "self",
  endpoint: "https://app.example.com/reintersect",
}).addBlock(Launch);

export const hostedApp = createReintersectApp({ name: "Hosted", hosting: "reintersect" }).addBlock(
  Launch,
);
