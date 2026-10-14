import type { ConversationCard } from "./card.ts";
import { Array, Either, Option, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { CandidateCardSchema, newConversationKey, newConversationRef } from "./candidates.ts";
import { cardText, relativeAge } from "./cardText.ts";
import { ActInputSchema, LinkInputSchema } from "./placementTasks.ts";

const CARD: ConversationCard = {
  id: "c1",
  title: "Invite emails landing in spam",
  line: "Kai is moving the from address back to the verified domain",
  status: "discussing",
  explicit: false,
  participants: [
    { id: "kai", messageCount: 6, lastAt: "2026-10-05T09:10:00.000Z" },
    { id: "theo", messageCount: 3, lastAt: "2026-10-05T09:08:00.000Z" },
  ],
  openQuestions: [{ messageId: "m21", askedBy: "kai", addressedTo: ["theo"] }],
  waitingOn: ["theo"],
  references: ["github:pr:2084"],
  lastMessages: [
    {
      id: "m45",
      authorId: "kai",
      authorKind: "member",
      createdAt: "2026-10-05T09:10:00.000Z",
      text: "from address fixed, sending a test invite",
      mentions: [],
      references: [],
      attachments: [],
      reactions: [],
      source: "native",
    },
  ],
  messageCount: 9,
  lastActivityAt: "2026-10-05T09:10:00.000Z",
};

describe("candidate cards", () => {
  const decode = Schema.decodeUnknownEither(CandidateCardSchema);

  it("needs a rank exactly when the card was retrieved", () => {
    expect(Either.isRight(decode({ ...CARD, candidateSource: "live" }))).toBe(true);
    expect(
      Either.isRight(decode({ ...CARD, candidateSource: "retrieved", retrievalRank: 0 })),
    ).toBe(true);
    expect(Either.isLeft(decode({ ...CARD, candidateSource: "retrieved" }))).toBe(true);
    expect(Either.isLeft(decode({ ...CARD, candidateSource: "live", retrievalRank: 2 }))).toBe(
      true,
    );
  });

  it("caps a LINK request at 8 targets and 6 retrieved cards", () => {
    const target = { message: CARD.lastMessages[0], context: [] };
    const retrieved = Array.map(Array.range(0, 6), (rank) => ({
      ...CARD,
      id: `c${rank}`,
      candidateSource: "retrieved",
      retrievalRank: rank,
    }));
    const decodeLink = Schema.decodeUnknownEither(LinkInputSchema);

    expect(
      Either.isRight(decodeLink({ targets: [target], cards: retrieved.slice(1), people: {} })),
    ).toBe(true);
    expect(Either.isLeft(decodeLink({ targets: [target], cards: retrieved, people: {} }))).toBe(
      true,
    );
    expect(
      Either.isLeft(decodeLink({ targets: Array.replicate(target, 9), cards: [], people: {} })),
    ).toBe(true);
    expect(Either.isLeft(decodeLink({ targets: [], cards: [], people: {} }))).toBe(true);
  });

  it("needs a people map on LINK and ACT requests, with status labels optional", () => {
    const target = { message: CARD.lastMessages[0], context: [] };
    const decodeLink = Schema.decodeUnknownEither(LinkInputSchema);
    const decodeAct = Schema.decodeUnknownEither(ActInputSchema);

    expect(Either.isLeft(decodeLink({ targets: [target], cards: [] }))).toBe(true);
    expect(Either.isLeft(decodeAct({ targets: [target] }))).toBe(true);
    expect(Either.isRight(decodeAct({ targets: [target], people: { kai: "Kai Moreau" } }))).toBe(
      true,
    );
    expect(Either.isLeft(decodeAct({ targets: [target], people: { kai: "" } }))).toBe(true);
    expect(
      Either.isRight(
        decodeLink({
          targets: [target],
          cards: [],
          people: {},
          statuses: { statuses: [{ id: "s1", label: "In review", phase: "doing" }] },
        }),
      ),
    ).toBe(true);
  });

  it("builds and reads new conversation references", () => {
    expect(newConversationRef(2)).toBe("new:2");
    expect(newConversationKey("new:k1")).toEqual(Option.some("k1"));
    expect(newConversationKey("smalltalk")).toEqual(Option.none());
  });
});

describe("card text", () => {
  it("renders age relative to the message", () => {
    const at = Date.parse("2026-10-08T09:10:00.000Z");

    expect(relativeAge(at, at + 30_000)).toBe("just now");
    expect(relativeAge(at, at + 60_000)).toBe("1 minute ago");
    expect(relativeAge(at, at + 5 * 3_600_000)).toBe("5 hours ago");
    expect(relativeAge(at, at + 3 * 86_400_000)).toBe("3 days ago");
    expect(relativeAge(at, at - 1000)).toBe("just now");
  });

  it("serialises a retrieved card with its age, source and recent messages", () => {
    expect(
      cardText({
        card: { ...CARD, candidateSource: "retrieved", retrievalRank: 1 },
        label: "C3",
        at: "2026-10-08T09:10:00.000Z",
      }),
    ).toBe(
      [
        "[C3] Invite emails landing in spam",
        "status: discussing · last active 3 days ago · source: retrieved #2",
        "line: Kai is moving the from address back to the verified domain",
        "participants: kai (6), theo (3)",
        "waiting on: theo",
        "open questions: kai → theo",
        "references: github:pr:2084",
        "recent:",
        "- kai: from address fixed, sending a test invite",
      ].join("\n"),
    );
  });

  it("resolves people and the status label when the request carries them", () => {
    expect(
      cardText({
        card: { ...CARD, status: "s2", candidateSource: "live" },
        label: "C1",
        at: "2026-10-05T09:40:00.000Z",
        people: { kai: "Kai Moreau", theo: "Theo Lind" },
        statuses: {
          statuses: [
            { id: "s1", label: "Talking", phase: "discussing" },
            { id: "s2", label: "Waiting on vendor", phase: "waiting" },
          ],
        },
      }),
    ).toBe(
      [
        "[C1] Invite emails landing in spam",
        "status: Waiting on vendor · last active 30 minutes ago · source: live",
        "line: Kai is moving the from address back to the verified domain",
        "participants: Kai Moreau (6), Theo Lind (3)",
        "waiting on: Theo Lind",
        "open questions: Kai Moreau → Theo Lind",
        "references: github:pr:2084",
        "recent:",
        "- Kai Moreau: from address fixed, sending a test invite",
      ].join("\n"),
    );
  });

  it("falls back to ids for people and statuses it cannot resolve", () => {
    expect(
      cardText({
        card: { ...CARD, participants: [], openQuestions: [], references: [], lastMessages: [] },
        label: "C1",
        at: "2026-10-05T09:40:00.000Z",
        people: { kai: "Kai Moreau" },
        statuses: { statuses: [{ id: "s1", label: "Talking", phase: "discussing" }] },
      }),
    ).toBe(
      [
        "[C1] Invite emails landing in spam",
        "status: discussing · last active 30 minutes ago",
        "line: Kai is moving the from address back to the verified domain",
        "waiting on: theo",
      ].join("\n"),
    );
  });

  it("drops empty sections for a bare card", () => {
    expect(
      cardText({
        card: {
          ...CARD,
          line: "",
          participants: [],
          openQuestions: [],
          waitingOn: [],
          references: [],
          lastMessages: [],
        },
        label: "C1",
        at: "2026-10-05T09:40:00.000Z",
      }),
    ).toBe("[C1] Invite emails landing in spam\nstatus: discussing · last active 30 minutes ago");
  });
});
