import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp, defineMessageAction } from "@reintersect/sdk/app";
import { createReintersectApp as createEffectApp } from "@reintersect/sdk/effect/app";
import { metricsPanel as effectMetricsPanel } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { metricsPanel } from "@reintersect/sdk/recipes";
import { createTestHost, findNodes, textOf } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockValidator } from "#testing/__tests__/validator";

const Revenue = metricsPanel({ type: "revenue" });

const week = {
  label: "7 days",
  metrics: [
    {
      label: "Revenue",
      value: 12_400,
      format: "currency" as const,
      currency: "EUR",
      delta: { value: 0.08, percent: true, goodWhen: "up" as const },
    },
    { label: "Orders", value: 312, trend: [40, 42, 51, 38, 44, 47, 50] },
  ],
  chart: {
    kind: "bar" as const,
    title: "Orders per day",
    series: [
      {
        name: "Orders",
        points: [
          { label: "Mon", value: 40 },
          { label: "Tue", value: 42 },
        ],
      },
    ],
  },
};

const Refresh = defineMessageAction(
  "refresh",
  { label: "Refresh metrics", scopes: ["blocks:write"], blocks: { Revenue } },
  async ({ message, reintersect }) => {
    await reintersect.blocks.update(Revenue, message.text, {
      state: {
        ranges: [week, { ...week, label: "30 days", chart: undefined }],
        updatedAt: "2026-10-05T09:00:00Z",
      },
    });
  },
);

const app = createReintersectApp({ name: "Metrics" }).addBlock(Revenue).addMessageAction(Refresh);

const makeHost = () => createTestHost(app, { validator: blockValidator });

describe("metrics panel recipe", () => {
  it("renders an empty panel until metrics arrive", async () => {
    const host = makeHost();
    const block = await host.insert(Revenue, {
      title: "Revenue",
      dashboardUrl: "https://bi.example.com",
    });

    expect(block.tree.attrs.summary).toBe("Revenue");
    expect(textOf(block.tree)).toContain("No metrics yet.");
  });

  it("renders one range as metrics and a chart", async () => {
    const host = makeHost();
    const block = await host.render(Revenue, { title: "Revenue" }, { ranges: [week] });

    expect(block.tree.attrs.summary).toBe("Revenue: Revenue €12.4K, Orders 312");
    expect(findNodes(block.tree, "uiMetric").map((metric) => metric.attrs)).toMatchObject([
      {
        label: "Revenue",
        value: 12_400,
        format: "currency",
        currency: "EUR",
        delta: { value: 0.08, percent: true, goodWhen: "up" },
      },
      { label: "Orders", value: 312 },
    ]);
    expect(findNodes(block.tree, "uiChart")[0]?.attrs).toMatchObject({
      kind: "bar",
      title: "Orders per day",
    });
    expect(findNodes(block.tree, "uiTabs")).toEqual([]);
  });

  it("switches ranges with host-local tabs after a push", async () => {
    const host = makeHost();
    const block = await host.insert(Revenue, { title: "Revenue" });

    await host.runMessageAction("refresh", { text: block.id });
    const viewed = await host.view(block);

    expect(findNodes(viewed.tree, "uiTab").map((tab) => tab.attrs?.label)).toEqual([
      "7 days",
      "30 days",
    ]);
    expect(textOf(viewed.tree)).toContain("Updated");
    expect(viewed.actions).toEqual({});
  });
});

const EffectRevenue = effectMetricsPanel({ type: "revenue", labels: { empty: "Nothing yet." } });
const effectApp = createEffectApp({ name: "Metrics" }).addBlock(EffectRevenue);

describe("metrics panel recipe (Effect)", () => {
  it.effect("renders through the Effect family", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(EffectRevenue, { title: "Revenue" });

      expect(textOf(block.tree)).toContain("Nothing yet.");
    }).pipe(Effect.provide(ReintersectTestHost.layer(effectApp, { validator: blockValidator }))),
  );
});
