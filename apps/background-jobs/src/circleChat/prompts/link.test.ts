import { describe, expect, it } from "@effect/vitest";
import {
  LINK_TARGETS_MAX,
  resolveInBatchChains,
  TARGET_CONTEXT_MAX,
} from "@reintersect/chat-structuring/contract";
import { Array, Option } from "effect";
import { buildLinkBatches } from "#circleChat/prompts/link";
import { candidateCard, chatMessage, minutesAfter } from "#circleChat/testFixtures";

const stream = Array.makeBy(14, (index) =>
  chatMessage({ id: `m-${index}`, createdAt: minutesAfter(index) }),
);

const cards = [candidateCard({ id: "post-a" }), candidateCard({ id: "post-b" })];

const shared = { stream, cards, people: { maya: "Maya" }, statuses: Option.none() };

describe("buildLinkBatches", () => {
  it("splits targets into batches that share one card list", () => {
    const targets = Array.drop(stream, 4);
    const batches = buildLinkBatches({ ...shared, targets: Array.reverse(targets) });

    expect(Array.map(batches, ({ targets: batch }) => batch.length)).toEqual([LINK_TARGETS_MAX, 2]);
    expect(Array.every(batches, (batch) => batch.cards === cards)).toBe(true);
    expect(Array.map(batches[0]?.targets ?? [], ({ message }) => message.id).slice(0, 2)).toEqual([
      "m-4",
      "m-5",
    ]);
  });

  it("gives each target at most three preceding stream messages", () => {
    const [batch] = buildLinkBatches({ ...shared, targets: [Array.unsafeGet(stream, 5)] });

    expect(Array.map(batch?.targets[0]?.context ?? [], ({ id }) => id)).toEqual([
      "m-2",
      "m-3",
      "m-4",
    ]);
    expect(batch?.targets[0]?.context.length).toBe(TARGET_CONTEXT_MAX);
  });

  it("lets a later target point at an earlier one with new:<j>", () => {
    const [batch] = buildLinkBatches({ ...shared, targets: Array.take(stream, 3) });
    const ids = Array.map(batch?.targets ?? [], ({ message }) => message.id);
    const resolved = resolveInBatchChains({
      results: [
        { messageId: ids[0] ?? "", scores: [{ candidate: "new", score: 0.9 }] },
        { messageId: ids[1] ?? "", scores: [{ candidate: "new:0", score: 0.8 }] },
        { messageId: ids[2] ?? "", scores: [{ candidate: "post-a", score: 0.7 }] },
      ],
    });

    expect(Array.map(resolved, ({ conversation }) => conversation)).toEqual([
      Option.some("new:0"),
      Option.some("new:0"),
      Option.some("post-a"),
    ]);
    expect(resolved[1]?.inBatchRef).toEqual(Option.some("new:0"));
  });

  it("names the people the batch mentions and carries the circle's statuses", () => {
    const [batch] = buildLinkBatches({
      targets: [
        chatMessage({
          id: "t-1",
          authorId: "kai",
          mentions: ["noor"],
          createdAt: minutesAfter(20),
        }),
      ],
      stream,
      cards: [
        candidateCard({
          id: "post-a",
          status: "status-review",
          participants: [{ id: "ada", messageCount: 1, lastAt: minutesAfter(0) }],
        }),
      ],
      people: { maya: "Maya", kai: "Kai", noor: "Noor", ada: "Ada", theo: "Theo" },
      statuses: Option.some({
        statuses: [{ id: "status-review", label: "In review", phase: "waiting" }],
      }),
    });

    expect(batch?.people).toEqual({ kai: "Kai", noor: "Noor", ada: "Ada", maya: "Maya" });
    expect(batch?.statuses).toEqual({
      statuses: [{ id: "status-review", label: "In review", phase: "waiting" }],
    });
  });
});
