import type { AppReply, SearchObject } from "@reintersect/sdk";
import type { Equal, Expect } from "#app/__tests__/expect";
import { createReintersectClient, Paragraph } from "@reintersect/sdk";
import { ReintersectAppClient } from "@reintersect/sdk/effect";
import {
  createReintersectApp as createEffectApp,
  defineEvent as defineEffectEvent,
} from "@reintersect/sdk/effect/app";
import { Effect } from "effect";
import { Card, knowledgeApp, Launch, pushApp, readerApp, Shipment, Ticket } from "./fixtures";

const reintersect = createReintersectClient(pushApp, { token: "reiapp_token" });

export async function pushes() {
  await reintersect.blocks.update(Launch, "blk_1", { state: { status: "shipped" } });
  await reintersect.blocks.update(Launch, "blk_1", { state: { owner: "ada" }, expectedVersion: 4 });

  // @ts-expect-error status must be one of the block's values
  await reintersect.blocks.update(Launch, "blk_1", { state: { status: "done" } });

  // @ts-expect-error unknown state keys are rejected
  await reintersect.blocks.update(Launch, "blk_1", { state: { statsu: "shipped" } });

  // @ts-expect-error Card was not added to this app
  await reintersect.blocks.update(Card, "blk_3", { state: { seen: true } });

  // @ts-expect-error replace needs the full state (status is required)
  await reintersect.blocks.replace(Launch, "blk_1", { state: { owner: "ada" } });

  await reintersect.blocks.insert(Launch, { conversationId: "c_1", props: { title: "Launch v2" } });
  await reintersect.blocks.insert(Launch, { replyTo: "r_1", props: { title: "Launch v2" } });

  // @ts-expect-error insert props are checked against the props schema
  await reintersect.blocks.insert(Launch, { conversationId: "c_1", props: { name: "Launch v2" } });

  // @ts-expect-error an insert needs a conversation or a reply to answer
  await reintersect.blocks.insert(Launch, { props: { title: "Launch v2" } });

  await reintersect.blocks.query(Launch, { stateMatch: { status: "open" }, limit: 25 });

  // @ts-expect-error stateMatch values follow the block state
  await reintersect.blocks.query(Launch, { stateMatch: { status: "closed" } });

  await reintersect.blocks.updateWhere(Launch, {
    stateMatch: { status: "open" },
    state: { status: "shipped" },
  });

  await reintersect.references.push({
    kind: Ticket.kind,
    externalId: "T-1",
    fields: { title: "Fix the build" },
    version: 1,
  });

  await reintersect.references.revalidate({ kind: Ticket.kind, externalId: "T-1" });

  // @ts-expect-error the app has no "deployment" reference kind
  await reintersect.references.revalidate({ kind: "deployment", externalId: "dpl_1" });

  await reintersect.notifications.send({ memberId: "m_1", text: "Shipped" });
  await reintersect.replies.create({
    conversationId: "c_1",
    content: <Paragraph>Shipped</Paragraph>,
  });
}

type Got = Awaited<ReturnType<typeof reintersect.blocks.get<typeof Launch>>>;
type Created = Awaited<ReturnType<typeof reintersect.replies.create>>;
type ExpectedTags = "ReintersectAppBlockNotFoundError" | "ReintersectAppTokenInvalidError";

export type GotState = Expect<
  Equal<
    Extract<Got, { readonly error: null }>["data"]["state"],
    { status: "open" | "shipped"; owner?: string | undefined }
  >
>;

export type GotErrorTags = Expect<
  Equal<Extract<Exclude<Got["error"], null>["_tag"], ExpectedTags>, ExpectedTags>
>;

export type CreatedReply = Expect<
  Equal<Extract<Created, { readonly error: null }>["data"], AppReply>
>;

const reader = createReintersectClient(readerApp, { installId: "inst_1" });

export async function readOnly() {
  await reader.blocks.get(Launch, "blk_1");
  await reader.blocks.revalidate("blk_1");

  // @ts-expect-error the app's derived scopes do not include blocks:write
  await reader.blocks.update(Launch, "blk_1", { state: { status: "shipped" } });

  // @ts-expect-error the app's derived scopes do not include notifications:write
  await reader.notifications.send({ memberId: "m_1", text: "Shipped" });

  // @ts-expect-error the app's derived scopes do not include references:write
  await reader.references.push({ kind: "ticket", externalId: "T-1", fields: {}, version: 1 });

  // @ts-expect-error the app's derived scopes do not include search:write
  await reader.searchObjects.remove({ kind: "ticket", externalId: "T-1" });

  // @ts-expect-error the app's derived scopes do not include memories:write
  await reader.memories.create({ text: "Ships on Thursdays" });
}

const indexer = createReintersectClient(knowledgeApp, { token: "reiapp_token" });

export async function knowledge() {
  await indexer.searchObjects.upsert({
    kind: Ticket.kind,
    externalId: "T-1",
    title: "Fix the build",
    url: "https://tickets.example.com/T-1",
    updatedAt: new Date(),
    visibility: { circleIds: ["circle_1"] },
  });
  await indexer.searchObjects.remove({ kind: "ticket", externalId: "T-1" });
  await indexer.memories.create({ text: "Ships on Thursdays", about: { memberId: "m_1" } });

  // @ts-expect-error the app has no "deployment" reference kind
  await indexer.searchObjects.remove({ kind: "deployment", externalId: "dpl_1" });

  await indexer.searchObjects.upsert({
    kind: "ticket",
    externalId: "T-1",
    title: "Fix the build",
    url: "https://tickets.example.com/T-1",
    // @ts-expect-error updatedAt takes a Date
    updatedAt: "2026-10-05",
    visibility: "workspace",
  });
}

type Upserted = Awaited<ReturnType<typeof indexer.searchObjects.upsert>>;

export type UpsertedObject = Expect<
  Equal<Extract<Upserted, { readonly error: null }>["data"], SearchObject>
>;

const ShipmentWriter = defineEffectEvent(
  "app.installed",
  { scopes: ["blocks:write"], blocks: { Shipment } },
  () => Effect.void,
);

const shipments = createEffectApp({ name: "Shipments" })
  .addBlock(Shipment)
  .addEvent(ShipmentWriter);

export const effectPushes = Effect.gen(function* () {
  const client = yield* ReintersectAppClient.make(shipments, { token: "reiapp_token" });

  const updated: { readonly state: { readonly shippedAt?: Date | undefined } } =
    yield* client.blocks.update(Shipment, "blk_1", { state: { shippedAt: new Date() } });

  void updated;

  // @ts-expect-error Effect state fields take their decoded type
  yield* client.blocks.update(Shipment, "blk_1", { state: { shippedAt: "2026-10-05" } });

  // @ts-expect-error Launch is not part of this app
  yield* client.blocks.get(Launch, "blk_2");
});
