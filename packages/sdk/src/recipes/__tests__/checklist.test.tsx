import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp } from "@reintersect/sdk/app";
import { createReintersectApp as createEffectApp } from "@reintersect/sdk/effect/app";
import { checklist as effectChecklist } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { checklist } from "@reintersect/sdk/recipes";
import { createTestHost, findNodes, textOf } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockValidator } from "#testing/__tests__/validator";

const Launch = checklist({ type: "launch-checklist" });
const app = createReintersectApp({ name: "Launches" }).addBlock(Launch);

const list = {
  title: "Launch day",
  items: [
    { id: "docs", label: "Docs" },
    { id: "blog", label: "Blog post" },
  ],
};

const makeHost = () => createTestHost(app, { validator: blockValidator });

describe("checklist recipe", () => {
  it("renders every item with its own toggle and progress", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, list);

    expect(block.tree.attrs.summary).toBe("Launch day: 0 of 2 done");
    expect(findNodes(block.tree, "uiProgress")[0]?.attrs).toMatchObject({ value: 0, max: 2 });
    expect(Object.values(block.actions)).toEqual([
      { name: "toggle", args: { id: "docs" } },
      { name: "toggle", args: { id: "blog" } },
    ]);
  });

  it("checks and unchecks items by pressing their toggles", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, list);
    const checked = await host.press(block, "Mark Docs done");
    const unchecked = await host.press(block, "Undo Docs");

    expect(checked.state).toEqual({ done: ["docs"] });
    expect(checked.block.tree.attrs.summary).toBe("Launch day: 1 of 2 done");
    expect(unchecked.state).toEqual({ done: [] });
  });

  it("celebrates a finished list and can start over", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, list);

    await host.act(block, "toggle", { id: "docs" });
    const finished = await host.act(block, "toggle", { id: "blog" });
    const reset = await host.press(block, "Start over");

    expect(finished.notice).toEqual({ tone: "success", text: "Everything on this list is done." });
    expect(textOf(finished.block.tree)).toContain("Everything on this list is done.");
    expect(reset.state).toEqual({ done: [] });
  });

  it("ignores items that are not on the list", async () => {
    const host = makeHost();
    const block = await host.insert(Launch, list);
    const result = await host.act(block, "toggle", { id: "press" });

    expect(result.notice).toEqual({
      tone: "warning",
      text: "That item is no longer on this list.",
    });
    expect(result.state).toBeUndefined();
  });

  it("rejects lists without items through the props schema", async () => {
    const host = makeHost();

    await expect(host.insert(Launch, { title: "Empty", items: [] })).rejects.toMatchObject({
      status: 422,
      code: "invalid_props",
    });
  });
});

const EffectLaunch = effectChecklist({ type: "launch-checklist" });
const effectApp = createEffectApp({ name: "Launches" }).addBlock(EffectLaunch);

describe("checklist recipe (Effect)", () => {
  it.effect("toggles through the Effect family", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(EffectLaunch, list);
      const result = yield* host.act(block, "toggle", { id: "blog" });

      expect(result.state).toEqual({ done: ["blog"] });
    }).pipe(Effect.provide(ReintersectTestHost.layer(effectApp, { validator: blockValidator }))),
  );
});
