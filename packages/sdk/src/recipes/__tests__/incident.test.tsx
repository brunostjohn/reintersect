import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp } from "@reintersect/sdk/app";
import { createReintersectApp as createEffectApp } from "@reintersect/sdk/effect/app";
import { incident as effectIncident } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { incident } from "@reintersect/sdk/recipes";
import { createTestHost, findNodes, testViewer, textOf } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockValidator } from "#testing/__tests__/validator";

const Outage = incident({ type: "outage" });
const app = createReintersectApp({ name: "Incidents" }).addBlock(Outage);

const grace = testViewer("Grace");

const report = {
  title: "Checkout errors",
  severity: "sev1" as const,
  summary: "Card payments fail for 30% of customers",
  commander: "Ada",
  channelUrl: "https://chat.example.com/incident-12",
};

const makeHost = () => createTestHost(app, { validator: blockValidator });

const stepStates = (tree: Parameters<typeof findNodes>[0]) =>
  findNodes(tree, "uiStep").map((step) => step.attrs?.state);

describe("incident recipe", () => {
  it("renders severity, phases and the commander", async () => {
    const host = makeHost();
    const block = await host.insert(Outage, report);

    expect(block.tree.attrs.summary).toBe("SEV 1 Checkout errors: Investigating");
    expect(findNodes(block.tree, "uiCallout")[0]?.attrs).toMatchObject({ tone: "danger" });
    expect(stepStates(block.tree)).toEqual(["running", "queued", "queued", "queued"]);
    expect(textOf(block.tree)).toContain("Commander: Ada");
  });

  it("advances through the phases and records who moved it", async () => {
    const host = makeHost();
    const block = await host.insert(Outage, report);
    const identified = await host.as(grace).press(block, "Mark identified");
    const monitoring = await host.press(block, "Start monitoring");

    expect(identified.state?.updates).toEqual([
      { phase: "identified", text: "Identified", by: "Grace" },
    ]);
    expect(stepStates(monitoring.block.tree)).toEqual(["done", "done", "running", "queued"]);
    expect(textOf(monitoring.block.tree)).not.toContain("Start monitoring");
  });

  it("posts updates from the collapsible form and validates them", async () => {
    const host = makeHost();
    const block = await host.insert(Outage, report);
    const empty = await host.press(block, "Post update", { text: "   " });
    const posted = await host.press(block, "Post update", {
      text: "Rolled back the payment service",
    });

    expect(findNodes(block.tree, "uiSection")[0]?.attrs).toMatchObject({
      handle: "s:update",
      collapsed: true,
    });
    expect(empty.fieldErrors).toEqual({ text: "Write an update first." });
    expect(textOf(posted.block.tree)).toContain("Rolled back the payment service");
  });

  it("resolves behind a confirm with a final summary", async () => {
    const host = makeHost();
    const block = await host.insert(Outage, report);
    const resolved = await host.press(block, "Resolve");

    expect(resolved.final).toEqual({ summary: "Resolved by Ada" });
    expect(stepStates(resolved.block.tree)).toEqual(["done", "done", "done", "done"]);
    expect(findNodes(resolved.block.tree, "uiButton")).toEqual([]);
  });
});

const EffectOutage = effectIncident({ type: "outage" });
const effectApp = createEffectApp({ name: "Incidents" }).addBlock(EffectOutage);

describe("incident recipe (Effect)", () => {
  it.effect("advances through the Effect family", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(EffectOutage, { title: "Slow search", severity: "sev3" });
      const result = yield* host.act(block, "advance", { phase: "identified" });

      expect(result.state).toMatchObject({ phase: "identified" });
    }).pipe(Effect.provide(ReintersectTestHost.layer(effectApp, { validator: blockValidator }))),
  );
});
