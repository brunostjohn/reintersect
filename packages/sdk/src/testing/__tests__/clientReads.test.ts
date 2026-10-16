import type { EventPayload } from "@reintersect/sdk/app";
import { createReintersectApp, defineEvent } from "@reintersect/sdk/app";
import { createTestHost } from "@reintersect/sdk/testing";
import { describe, expect, it } from "vitest";
import { Launch } from "./fixtures";

const observed: Array<unknown> = [];

const Sweep = defineEvent(
  "decision.published",
  { scopes: ["blocks:write"], blocks: { Launch } },
  async ({ decision, reintersect }) => {
    const found = await reintersect.blocks.get(Launch, decision.id);
    const missing = await reintersect.blocks.get(Launch, "blk_missing");
    const firstPage = await reintersect.blocks.query(Launch, {
      stateMatch: { status: "open" },
      limit: 1,
    });
    const swept = await reintersect.blocks.updateWhere(Launch, {
      stateMatch: { status: "open" },
      state: { status: "closed" },
    });

    observed.push({
      found: found.data?.state,
      missing: missing.error?._tag,
      page: firstPage.data?.items.map(({ id }) => id),
      nextCursor: firstPage.data?.nextCursor,
      swept: swept.data,
    });
  },
);

const sweeps = createReintersectApp({ name: "Sweeps" }).addBlock(Launch).addEvent(Sweep);

const published = (id: string): EventPayload<"decision.published"> => ({
  decision: {
    id,
    conversationId: "conv_1",
    circleId: "circle_1",
    circleName: "Launches",
    title: "Ship it",
    summary: "We ship on Friday",
    url: "https://app.reintersect.com/d/1",
    version: 1,
    publishedAt: new Date("2026-10-05T09:00:00Z"),
  },
});

describe("fake client reads", () => {
  it("reads stored blocks, pages queries and applies updateWhere as a push", async () => {
    const host = createTestHost(sweeps, { now: new Date("2026-10-05T09:00:00Z") });
    const first = await host.insert(Launch, { title: "Spring" });
    const second = await host.insert(Launch, { title: "Autumn" });

    await host.emit("decision.published", published(first.id));
    const push = await host.expectPushed("blocks.updateWhere");

    expect(observed).toEqual([
      {
        found: { status: "open" },
        missing: "ReintersectAppBlockNotFoundError",
        page: [first.id],
        nextCursor: first.id,
        swept: { updatedCount: 2 },
      },
    ]);
    expect(push).toMatchObject({
      type: "launch",
      stateMatch: { status: "open" },
      state: { status: "closed" },
      updatedCount: 2,
    });
    expect((await host.block(second.id)).state).toEqual({ status: "closed" });
  });
});
