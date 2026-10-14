import type { AgreedCandidate } from "@reintersect/chat-structuring/status";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  AGREED_JEV_STATE_HEAD_MESSAGES,
  AGREED_JEV_STATE_TAIL_MESSAGES,
} from "#circleChat/agreed/questions";
import { agreedJevState } from "#circleChat/agreed/state";
import { chatMessage, minutesAfter } from "#circleChat/testFixtures";

const PEOPLE = { wren: "Wren", oskar: "Oskar", pilar: "Pilar" };

const CANDIDATE: AgreedCandidate = {
  proposalId: "m2",
  proposerId: "wren",
  implied: false,
  supporters: ["oskar", "pilar"],
  evidenceMessageIds: ["m2", "m3"],
  reactionSupporters: ["pilar"],
  disputed: false,
};

const MESSAGES = [
  chatMessage({ id: "m1", authorId: "oskar", text: "when do we ship the widget?" }),
  chatMessage({
    id: "m2",
    authorId: "wren",
    text: "let's ship the widget on tuesday",
    createdAt: minutesAfter(1),
    replyToId: "m1",
    reactions: [{ emoji: "👍", actorIds: ["pilar"] }],
  }),
  chatMessage({
    id: "m3",
    authorId: "oskar",
    text: "perfect",
    createdAt: minutesAfter(2),
    replyToId: "m2",
  }),
  chatMessage({
    id: "m4",
    authorId: "pilar",
    text: "I'll tell support",
    createdAt: minutesAfter(3),
    replyToId: "m3",
  }),
];

describe("agreedJevState", () => {
  it("shows the proposal, what it answers, its backing and every later message by position", () => {
    expect(agreedJevState({ candidate: CANDIDATE, messages: MESSAGES, people: PEOPLE })).toEqual({
      proposal: {
        author: "Wren",
        text: "let's ship the widget on tuesday",
        in_reply_to: { author: "Oskar", text: "when do we ship the widget?" },
        reactions: [{ emoji: "👍", people: ["Pilar"] }],
      },
      backing: { messages: [1], reactions: ["Pilar"] },
      after: [
        { position: 1, author: "Oskar", text: "perfect", reply_to: "proposal", reactions: [] },
        { position: 2, author: "Pilar", text: "I'll tell support", reply_to: 1, reactions: [] },
      ],
    });
  });

  it("keeps the head and tail of a long tail of replies and says how many it skipped", () => {
    const replies = Array.makeBy(40, (index) =>
      chatMessage({
        id: `r${index}`,
        authorId: "oskar",
        text: `reply ${index}`,
        createdAt: minutesAfter(index + 4),
      }),
    );
    const { after } = agreedJevState({
      candidate: CANDIDATE,
      messages: [...MESSAGES, ...replies],
      people: PEOPLE,
    });

    expect(after).toHaveLength(AGREED_JEV_STATE_HEAD_MESSAGES + AGREED_JEV_STATE_TAIL_MESSAGES + 1);
    expect(after[AGREED_JEV_STATE_HEAD_MESSAGES]).toEqual({
      skipped_messages: 42 - AGREED_JEV_STATE_HEAD_MESSAGES - AGREED_JEV_STATE_TAIL_MESSAGES,
    });
  });
});
