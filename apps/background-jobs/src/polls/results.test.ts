import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { loadPollResults } from "./results";

const attrs = {
  id: "poll-1",
  question: "Which day?",
  options: [
    { id: "option-1", label: "Monday" },
    { id: "option-2", label: "Tuesday" },
  ],
  allowMultiple: true,
  closesAt: null,
  published: true,
};
const document = { id: "post-1", content: { type: "doc", content: [{ type: "poll", attrs }] } };
const member = {
  id: "member-1",
  user: { name: "Bruno St John", firstName: "Bruno", lastName: "St John" },
};
const storedPoll = {
  ...attrs,
  postId: "post-1",
  commentId: null,
  closedAt: null,
  options: attrs.options,
  votes: [
    { optionId: "option-1", memberId: member.id, member },
    { optionId: "option-2", memberId: member.id, member },
  ],
};

describe("poll evidence", () => {
  it.effect(
    "uses current votes, named members, respondent-based percentages and an observation time",
    () => {
      const findMany = vi.fn(() => Effect.succeed([storedPoll]));
      return Effect.gen(function* () {
        const results = yield* loadPollResults({ postId: "post-1", documents: [document] });
        expect(findMany).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: { in: ["poll-1"] }, postId: "post-1" } }),
        );
        expect(results[0]?.text).toContain("Poll results observed 1970-01-01T00:00:00.000Z");
        expect(results[0]?.text).toContain("1 respondents");
        expect(results[0]?.text).toContain(
          "Monday: 1 votes (100% of respondents): Bruno St John (member member-1)",
        );
        expect(results[0]?.text).toContain("Tuesday: 1 votes (100% of respondents)");
      }).pipe(Effect.provide(Layer.succeed(PrismaService, { poll: { findMany } } as never)));
    },
  );

  it.effect("treats an elapsed deadline as closed before the worker runs", () =>
    Effect.gen(function* () {
      const results = yield* loadPollResults({ postId: "post-1", documents: [document] });
      expect(results[0]?.text).toContain("Status: closed");
    }).pipe(
      Effect.provide(
        Layer.succeed(PrismaService, {
          poll: { findMany: () => Effect.succeed([{ ...storedPoll, closesAt: new Date(0) }]) },
        } as never),
      ),
    ),
  );

  it.effect("does not load votes for ordinary documents or quoted poll snapshots", () => {
    const findMany = vi.fn();
    return Effect.gen(function* () {
      expect(
        yield* loadPollResults({
          postId: "post-1",
          documents: [
            {
              id: "post-1",
              content: {
                type: "doc",
                content: [{ type: "quote", content: document.content.content }],
              },
            },
          ],
        }),
      ).toEqual([]);
      expect(findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(Layer.succeed(PrismaService, { poll: { findMany } } as never)));
  });
});
