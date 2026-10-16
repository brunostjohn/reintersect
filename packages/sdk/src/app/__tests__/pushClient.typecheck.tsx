import { type ClientOf, createReintersectApp, defineEvent } from "@reintersect/sdk/app";
import { Text } from "@reintersect/sdk/components";
import { OnDecision } from "./app.typecheck";
import { DeploymentCard, GoNoGo, Poll, teamConfig, vercelEnv } from "./fixtures";
import { Release } from "./mounts.typecheck";

const app = createReintersectApp({ name: "Launchpad", env: vercelEnv, installConfig: teamConfig })
  .addBlock(GoNoGo)
  .addBlock(Poll)
  .addEvent(OnDecision);

declare const reintersect: ClientOf<typeof app>;

export async function pushes() {
  await reintersect.blocks.update(GoNoGo, "blk_1", { state: { status: "shipped" } });
  await reintersect.blocks.update(GoNoGo, "blk_1", { state: { deadline: "2026-10-05T09:00:00Z" } });
  await reintersect.blocks.update(Poll, "blk_2", { state: { closedAt: null }, expectedVersion: 4 });

  // @ts-expect-error status must be one of the block's values
  await reintersect.blocks.update(GoNoGo, "blk_1", { state: { status: "done" } });

  // @ts-expect-error unknown state keys are rejected
  await reintersect.blocks.update(GoNoGo, "blk_1", { state: { statsu: "shipped" } });

  // @ts-expect-error DeploymentCard was not added to this app
  await reintersect.blocks.update(DeploymentCard, "blk_3", { state: {} });

  // @ts-expect-error replace needs the full state (closedAt is required)
  await reintersect.blocks.replace(Poll, "blk_2", { state: { status: "open" } });

  await reintersect.blocks.insert(GoNoGo, { conversationId: "c_1", props: { title: "Launch v2" } });

  // @ts-expect-error insert props are checked against the props schema
  await reintersect.blocks.insert(GoNoGo, { conversationId: "c_1", props: { name: "Launch v2" } });

  const { data, error } = await reintersect.replies.create({
    conversationId: "c_1",
    content: <Text>Shipped</Text>,
  });
  void data;
  void error;

  await reintersect.notifications.send({ memberId: "m_1", text: "Shipped" });

  // @ts-expect-error the app's derived scopes do not include references:write
  await reintersect.references.revalidate({ kind: "deployment", externalId: "dpl_1" });

  // @ts-expect-error the app's derived scopes do not include references:write
  await reintersect.references.push({
    kind: "deployment",
    externalId: "dpl_1",
    fields: {},
    version: 1,
  });
}

const ReleaseWriter = defineEvent(
  "decision.updated",
  { scopes: ["blocks:write"], blocks: { Release } },
  async () => undefined,
);

const releaseApp = createReintersectApp({ name: "U" }).addBlock(Release).addEvent(ReleaseWriter);

declare const releases: ClientOf<typeof releaseApp>;

export const accepted = releases.blocks.update(Release, "b", { state: { status: "shipped" } });

export const replaced = releases.blocks.replace(Release, "b", {
  // @ts-expect-error replace is exact: shipped needs shippedAt
  state: { status: "shipped" },
});
