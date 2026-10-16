import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp, defineMessageAction } from "@reintersect/sdk/app";
import { createReintersectApp as createEffectApp } from "@reintersect/sdk/effect/app";
import { deployment as effectDeployment } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { deployment } from "@reintersect/sdk/recipes";
import { buttonsOf, createTestHost, findNodes, textOf } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockValidator } from "#testing/__tests__/validator";

const Deploy = deployment({ type: "deploy" });

const Progress = defineMessageAction(
  "progress",
  { label: "Report progress", scopes: ["blocks:write"], blocks: { Deploy } },
  async ({ message, reintersect }) => {
    await reintersect.blocks.update(Deploy, message.text, {
      state: {
        status: "failure",
        steps: [
          { label: "Build", state: "success" },
          { label: "Migrate", state: "failure" },
          { label: "Release", state: "queued" },
        ],
        error: "Migration 42 timed out",
      },
    });
    return { notice: "Progress recorded" };
  },
);

const app = createReintersectApp({ name: "Deploys" }).addBlock(Deploy).addMessageAction(Progress);

const release = {
  service: "api",
  environment: "production",
  version: "v2.4.0",
  url: "https://api.example.com",
  logsUrl: "https://ci.example.com/runs/7",
};

const makeHost = () => createTestHost(app, { validator: blockValidator });

describe("deployment recipe", () => {
  it("renders the queued deployment with logs first and a guarded cancel", async () => {
    const host = makeHost();
    const block = await host.insert(Deploy, release);

    expect(block.tree.attrs.summary).toBe("api to production: Queued");
    expect(buttonsOf(block.tree, block.actions)).toMatchObject([
      { label: "Logs", buttonType: "link", href: "https://ci.example.com/runs/7" },
      { label: "Open", buttonType: "link", href: "https://api.example.com" },
      {
        label: "Cancel",
        action: { name: "cancel" },
        intent: "destructive",
        confirm: { title: "Cancel this deployment?" },
      },
    ]);
  });

  it("leads with retry after a failure and with the release once it's live", async () => {
    const host = makeHost();
    const failed = await host.render(Deploy, release, { status: "failure", steps: [] });
    const live = await host.render(Deploy, release, { status: "success", steps: [] });

    expect(buttonsOf(failed.tree, failed.actions).map((button) => button.label)).toEqual([
      "Retry",
      "Logs",
      "Open",
    ]);
    expect(buttonsOf(live.tree, live.actions).map((button) => button.label)).toEqual([
      "Open",
      "Logs",
    ]);
  });

  it("shows pushed step progress after a refresh on view", async () => {
    const host = makeHost();
    const block = await host.insert(Deploy, release);

    await host.runMessageAction("progress", { text: block.id });
    await host.expectPushed("blocks.update", (push) => push.blockId === block.id);
    const viewed = await host.view(block);

    expect(viewed.tree.attrs.summary).toBe("api to production: Failed");
    expect(findNodes(viewed.tree, "uiStep").map((step) => step.attrs?.state)).toEqual([
      "success",
      "failure",
      "queued",
    ]);
    expect(textOf(viewed.tree)).toContain("Migration 42 timed out");
  });

  it("retries a failed deployment and cancels a running one", async () => {
    const host = makeHost();
    const block = await host.insert(Deploy, release);

    await host.runMessageAction("progress", { text: block.id });
    const retried = await host.press(await host.view(block), "Retry");
    const cancelled = await host.press(block, "Cancel");

    expect(retried.state).toMatchObject({ status: "queued" });
    expect(retried.block.state.steps.map((step) => step.state)).toEqual([
      "queued",
      "queued",
      "queued",
    ]);
    expect(textOf(retried.block.tree)).not.toContain("Migration 42 timed out");
    expect(cancelled.state?.steps.map((step) => step.state)).toEqual([
      "cancelled",
      "cancelled",
      "cancelled",
    ]);
  });
});

const EffectDeploy = effectDeployment({ type: "deploy", labels: { cancel: "Stop" } });
const effectApp = createEffectApp({ name: "Deploys" }).addBlock(EffectDeploy);

describe("deployment recipe (Effect)", () => {
  it.effect("cancels through the Effect family", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(EffectDeploy, release);
      const result = yield* host.press(block, "Stop");

      expect(result.state).toMatchObject({ status: "cancelled" });
    }).pipe(Effect.provide(ReintersectTestHost.layer(effectApp, { validator: blockValidator }))),
  );
});
