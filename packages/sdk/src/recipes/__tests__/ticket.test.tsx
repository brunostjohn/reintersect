import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp, defineReference } from "@reintersect/sdk/app";
import { createReintersectApp as createEffectApp } from "@reintersect/sdk/effect/app";
import { ticket as effectTicket } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { ticket } from "@reintersect/sdk/recipes";
import { buttonsOf, createTestHost, findNodes, textOf } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockValidator } from "#testing/__tests__/validator";

const Issue = ticket({ type: "issue" });

const IssueLink = defineReference("issue", {
  patterns: { issue: "https://tracker.example.com/:key" },
  block: Issue,
  resolve: ({ params }) => ({
    externalId: params.key,
    title: `Printer jam ${params.key}`,
    status: { state: "running", label: "In progress" },
    block: {
      props: { key: params.key, title: "Printer jam", priority: "urgent" as const },
      state: { status: "in_progress" as const },
    },
  }),
});

const app = createReintersectApp({ name: "Tracker" }).addBlock(Issue).addReference(IssueLink);

const printer = {
  key: "OPS-12",
  title: "Printer jam on floor 3",
  url: "https://tracker.example.com/OPS-12",
  priority: "high" as const,
  tags: [{ name: "hardware", color: "#d97706" as const }, { name: "office" }],
};

const makeHost = () => createTestHost(app, { validator: blockValidator });

describe("ticket recipe", () => {
  it("renders the key, status, tags and facts", async () => {
    const host = makeHost();
    const block = await host.insert(Issue, printer);

    expect(block.tree.attrs.summary).toBe("OPS-12 Printer jam on floor 3: Open");
    expect(findNodes(block.tree, "uiBadge").map((badge) => badge.attrs?.label)).toEqual([
      "OPS-12",
      "hardware",
      "office",
      "High",
    ]);
    expect(textOf(block.tree)).toContain("Assignee: Unassigned");
    expect(buttonsOf(block.tree, block.actions).map((button) => button.label)).toEqual([
      "Start work",
      "Close ticket",
      "Open ticket",
    ]);
  });

  it("moves through its workflow and closes behind a confirm", async () => {
    const host = makeHost();
    const block = await host.insert(Issue, printer);
    const started = await host.press(block, "Start work");
    const finished = await host.press(block, "Mark done");
    const closed = await host.press(block, "Close ticket");
    const reopened = await host.press(block, "Reopen");

    expect(started.state).toEqual({ status: "in_progress" });
    expect(finished.state).toEqual({ status: "done" });
    expect(closed.block.tree.attrs.summary).toBe("OPS-12 Printer jam on floor 3: Closed");
    expect(reopened.state).toEqual({ status: "open" });
  });

  it("serves as the block of a reference", async () => {
    const host = makeHost();
    const resolved = await host.resolveReference("https://tracker.example.com/OPS-7");

    expect(resolved).toMatchObject({ access: "granted", externalId: "OPS-7" });
    expect(resolved.block?.tree.attrs.summary).toBe("OPS-7 Printer jam: In progress");
  });
});

const EffectIssue = effectTicket({ type: "issue", labels: { start: "Pick up" } });
const effectApp = createEffectApp({ name: "Tracker" }).addBlock(EffectIssue);

describe("ticket recipe (Effect)", () => {
  it.effect("moves through the Effect family", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(EffectIssue, { key: "OPS-1", title: "Desk" });
      const result = yield* host.press(block, "Pick up");

      expect(result.state).toEqual({ status: "in_progress" });
    }).pipe(Effect.provide(ReintersectTestHost.layer(effectApp, { validator: blockValidator }))),
  );
});
