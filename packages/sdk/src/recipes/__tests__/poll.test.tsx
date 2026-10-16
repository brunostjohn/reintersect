import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp } from "@reintersect/sdk/app";
import { createReintersectApp as createEffectApp } from "@reintersect/sdk/effect/app";
import { poll as effectPoll } from "@reintersect/sdk/effect/recipes";
import { ReintersectTestHost } from "@reintersect/sdk/effect/testing";
import { poll } from "@reintersect/sdk/recipes";
import { createTestHost, findNodes, testViewer, textOf } from "@reintersect/sdk/testing";
import { Effect } from "effect";
import { blockValidator } from "#testing/__tests__/validator";

const Lunch = poll({
  type: "lunch-poll",
  choices: ["pizza", "sushi", "salad"],
  choiceLabels: { pizza: "Pizza", sushi: "Sushi", salad: { label: "Salad", description: "Light" } },
});
const Secret = poll({
  type: "secret-poll",
  choices: ["yes", "no"],
  choiceLabels: { yes: "Yes", no: "No" },
  anonymous: true,
});
const app = createReintersectApp({ name: "Polls" }).addBlock(Lunch).addBlock(Secret);

const grace = testViewer("Grace");
const olu = testViewer("Olu");

const makeHost = () => createTestHost(app, { validator: blockValidator });

describe("poll recipe", () => {
  it("renders a host-tallied choice group with the deadline", async () => {
    const host = makeHost();
    const block = await host.insert(Lunch, {
      question: "Lunch on Friday?",
      closesAt: "2026-10-09T11:00:00Z",
    });
    const [group] = findNodes(block.tree, "uiChoiceGroup");

    expect(group?.attrs).toMatchObject({ input: "i:choice", results: "host", anonymous: false });
    expect(textOf(block.tree)).toContain("Closes");
    expect(textOf(block.tree)).toContain("Salad");
  });

  it("closes with the winner from the tallies", async () => {
    const host = makeHost();
    const block = await host.insert(Lunch, { question: "Lunch on Friday?" });

    await host.vote(block, "choice", "pizza");
    await host.as(grace).vote(block, "choice", "pizza");
    await host.as(olu).vote(block, "choice", "sushi");
    const closed = await host.press(block, "Close poll");

    expect(closed.final).toEqual({ summary: "Pizza won with 2 votes." });
    expect(closed.state).toEqual({ closed: true, winners: ["pizza"], votes: 2 });
    expect(closed.block.tree.attrs.summary).toBe("Lunch on Friday? Pizza won with 2 votes.");
    expect(findNodes(closed.block.tree, "uiChoiceGroup")[0]?.attrs).toMatchObject({
      label: "Your vote",
      results: "host",
    });
  });

  it("reports ties and empty polls", async () => {
    const host = makeHost();
    const tied = await host.insert(Lunch, { question: "Tie?" });
    const empty = await host.insert(Lunch, { question: "Anyone?" });

    await host.vote(tied, "choice", "pizza");
    await host.as(grace).vote(tied, "choice", "salad");

    expect((await host.act(tied, "close")).final).toEqual({
      summary: "Pizza and Salad tied with 1 vote each.",
    });
    expect((await host.act(empty, "close")).final).toEqual({
      summary: "The poll closed with no votes.",
    });
  });

  it("keeps anonymous voters hidden and the close control creator-only", async () => {
    const host = makeHost();
    const block = await host.insert(Secret, { question: "Ship on Friday?" });

    await host.as(grace).vote(block, "choice", "yes");

    expect(await host.tallies(block)).toEqual({ choice: { yes: 1, no: 0 } });
    expect(await host.voters(block, "choice", "yes")).toEqual([]);
    expect(textOf(await host.as(grace).visible(block))).not.toContain("Close poll");
  });
});

const Effective = effectPoll({
  type: "lunch-poll",
  choices: ["pizza", "sushi"],
  choiceLabels: { pizza: "Pizza", sushi: "Sushi" },
  labels: { close: "End vote" },
});
const effectApp = createEffectApp({ name: "Polls" }).addBlock(Effective);

describe("poll recipe (Effect)", () => {
  it.effect("closes through the Effect family", () =>
    Effect.gen(function* () {
      const host = yield* ReintersectTestHost;

      const block = yield* host.insert(Effective, { question: "Lunch?" });
      yield* host.vote(block, "choice", "sushi");
      const closed = yield* host.press(block, "End vote");

      expect(closed.final).toEqual({ summary: "Sushi won with 1 vote." });
    }).pipe(Effect.provide(ReintersectTestHost.layer(effectApp, { validator: blockValidator }))),
  );
});
