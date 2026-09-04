import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { buildPostDocument } from "./postDocuments";

const POST = {
  aiGeneratedSummary: null,
  aiGeneratedTitle: null,
  author: { user: { firstName: "Ada", lastName: "Lovelace", name: "Countess Lovelace" } },
  authorId: "member-1",
  content: {
    content: [{ content: [{ text: "Body", type: "text" }], type: "paragraph" }],
    type: "doc",
  },
  createdAt: new Date("2026-08-11T09:30:00.000Z"),
  updatedAt: new Date("2026-08-11T09:30:00.000Z"),
  editedAt: null,
  commentCount: 0,
  eventCount: 0,
  currentDecisionId: "decision-1",
  latestDecisionRunId: null,
  currentDecision: {
    createdAt: new Date("2026-08-12T09:30:00.000Z"),
    document: {
      content: [
        {
          content: [{ text: "The team chose the rollback.", type: "text" }],
          type: "paragraph",
        },
      ],
      type: "doc",
    },
    titleText: "Roll the replica back",
  },
  id: "post-1",
  team: { orgId: "org-1" },
  teamId: "team-1",
  seeded: false,
  title: {
    content: [{ content: [{ text: "Title", type: "text" }], type: "paragraph" }],
    type: "doc",
  },
};

describe("buildPostDocument", () => {
  it.effect("includes the current decision projection", () =>
    Effect.gen(function* () {
      const document = yield* buildPostDocument(POST);

      expect(document).toMatchObject({
        authorName: "Countess Lovelace",
        decisionDocumentText: "The team chose the rollback.",
        decisionTitle: "Roll the replica back",
        decidedAt: Math.floor(new Date("2026-08-12T09:30:00.000Z").getTime() / 1000),
      });
    }),
  );
});
