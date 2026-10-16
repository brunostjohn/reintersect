import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp } from "@reintersect/sdk/app";
import { createReintersectApp as createEffectApp } from "@reintersect/sdk/effect/app";
import { approval as effectApproval } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { approval } from "@reintersect/sdk/recipes";
import { buttonsOf, createTestHost, testViewer, textOf } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockValidator } from "#testing/__tests__/validator";

const Expense = approval({ type: "expense-approval", title: "Expense approval" });
const app = createReintersectApp({ name: "Expenses" }).addBlock(Expense);

const ada = testViewer("Ada");
const grace = testViewer("Grace");

const request = {
  title: "New laptop",
  description: "Replacing a 2019 machine",
  requestedBy: "Grace",
  approvers: [ada.memberId],
  facts: [{ label: "Amount", value: "2,400 EUR" }],
};

const makeHost = () => createTestHost(app, { actor: ada, validator: blockValidator });

describe("approval recipe", () => {
  it("renders the request with approver-only controls", async () => {
    const host = makeHost();
    const block = await host.insert(Expense, request);

    expect(block.tree.attrs.summary).toBe("New laptop: Waiting for approval");
    expect(textOf(block.tree)).toContain("2,400 EUR");
    expect(textOf(await host.visible(block))).toContain("Approve");
    expect(textOf(await host.as(grace).visible(block))).not.toContain("Approve");
  });

  it("approves with a final summary and locks the block", async () => {
    const host = makeHost();
    const block = await host.insert(Expense, request);
    const result = await host.press(block, "Approve");

    expect(result.state).toEqual({ status: "approved", decidedBy: "Ada" });
    expect(result.final).toEqual({ summary: "Approved by Ada" });
    expect(textOf(result.block.tree)).toContain("Approved by Ada");
    await expect(host.act(block, "reject")).rejects.toMatchObject({
      _tag: "ReintersectTestBlockFinalError",
    });
  });

  it("guards reject with a destructive confirm", async () => {
    const host = makeHost();
    const block = await host.insert(Expense, request);
    const [, reject] = buttonsOf(block.tree, block.actions);

    expect(reject).toMatchObject({
      label: "Reject",
      intent: "destructive",
      confirm: { title: "Reject this request?" },
    });
    expect((await host.press(block, "Reject")).final).toEqual({ summary: "Rejected by Ada" });
  });

  it("refuses decisions from members who are not approvers", async () => {
    const host = makeHost();
    const block = await host.insert(Expense, request);
    const result = await host.as(grace).act(block, "approve");

    expect(result.notice).toEqual({
      tone: "danger",
      text: "Only the listed approvers can decide this request.",
    });
    expect(result.block.state).toEqual({ status: "pending" });
  });

  it("lets anyone decide when no approvers are listed", async () => {
    const host = makeHost();
    const block = await host.insert(Expense, { title: "Team lunch" });

    expect((await host.as(grace).press(block, "Approve")).final).toEqual({
      summary: "Approved by Grace",
    });
  });
});

const EffectExpense = effectApproval({
  type: "expense-approval",
  labels: { approve: "Sign off" },
});
const effectApp = createEffectApp({ name: "Expenses" }).addBlock(EffectExpense);

describe("approval recipe (Effect)", () => {
  it.effect("approves through the Effect family with custom labels", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(EffectExpense, { title: "Team lunch" });
      const result = yield* host.press(block, "Sign off");

      expect(result.final).toEqual({ summary: "Approved by Ada" });
    }).pipe(Effect.provide(ReintersectTestHost.layer(effectApp, { validator: blockValidator }))),
  );
});
