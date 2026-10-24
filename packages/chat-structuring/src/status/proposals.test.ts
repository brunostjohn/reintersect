import type { ChatMessage, SettledProposal } from "#contract/index";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { agreedProposals } from "./proposals.ts";

const START = Date.parse("2026-10-05T09:00:00.000Z");

const say = (
  id: string,
  authorId: string,
  text: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(START + Number(id.slice(1)) * 60_000).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...extra,
});

const PROPOSED = say("m1", "kai", "let's move the weekly sync to thursdays");

const MESSAGES = [
  PROPOSED,
  say("m2", "theo", "works for me"),
  say("m3", "kai", "great, i'll update the invite"),
  say("m4", "ada", "actually thursdays clash with the board call, can we not"),
  say("m5", "noor", "ha, the invite bot will have a meltdown"),
];

const proposal = (overrides: Partial<SettledProposal> = {}): SettledProposal => ({
  proposalId: "m1",
  kind: "way_of_working",
  commits: true,
  acceptanceIds: ["m2"],
  objectionIds: [],
  statement: "Hold the weekly sync on Thursdays",
  ...overrides,
});

const passing = (
  proposals: ReadonlyArray<SettledProposal>,
  messages: ReadonlyArray<ChatMessage> = MESSAGES,
  reactionAcceptance?: boolean,
) =>
  Array.map(
    agreedProposals({ output: { proposals }, messages, reactionAcceptance }),
    ({ candidate }) => candidate.proposalId,
  );

describe("the code gate on a named proposal", () => {
  it("passes a committing proposal someone else accepted", () => {
    expect(passing([proposal()])).toEqual(["m1"]);
  });

  it("passes every committing kind and nothing else", () => {
    for (const kind of ["plan", "choice", "priority", "defer", "way_of_working"] as const) {
      expect(passing([proposal({ kind })])).toEqual(["m1"]);
    }
    for (const kind of [
      "principle",
      "logistics",
      "task_request",
      "status_update",
      "answer",
      "opinion",
      "joke",
    ] as const) {
      expect(passing([proposal({ kind })])).toEqual([]);
    }
  });

  it("turns down agreement in principle, where nobody commits to act", () => {
    expect(passing([proposal({ commits: false })])).toEqual([]);
  });

  it("counts only acceptances from someone other than the proposer, after the proposal", () => {
    expect(passing([proposal({ acceptanceIds: ["m3"] })])).toEqual([]);
    expect(passing([proposal({ proposalId: "m2", acceptanceIds: ["m1"] })])).toEqual([]);
    expect(passing([proposal({ acceptanceIds: ["m9"] })])).toEqual([]);
  });

  it("never counts Reintersect or an app as the one accepting", () => {
    const fromAgent = [PROPOSED, say("m2", "reintersect", "sounds good", { authorKind: "agent" })];

    expect(passing([proposal()], fromAgent)).toEqual([]);
  });

  it("counts an external person from a shared channel", () => {
    const fromCustomer = [PROPOSED, say("m2", "client", "yes", { authorKind: "external" })];

    expect(passing([proposal()], fromCustomer)).toEqual(["m1"]);
  });

  it("turns down a proposal with an objection after its last acceptance", () => {
    expect(passing([proposal({ objectionIds: ["m4"] })])).toEqual([]);
  });

  it("keeps a proposal whose objection was answered by a later acceptance", () => {
    const answered = [
      ...MESSAGES,
      say("m6", "ada", "ok, moving the board call works, thursdays it is"),
    ];

    expect(
      passing([proposal({ acceptanceIds: ["m2", "m6"], objectionIds: ["m4"] })], answered),
    ).toEqual(["m1"]);
  });

  it("ignores talk about the wider topic the answer doesn't list as an objection", () => {
    expect(passing([proposal()])).toEqual(["m1"]);
  });

  it("counts an agreeing reaction from someone else only when reactions accept", () => {
    const reacted = [
      say("m1", "kai", "let's move the weekly sync to thursdays", {
        reactions: [{ emoji: "\u{1F44D}", actorIds: ["theo", "kai"] }],
      }),
    ];
    const named = [proposal({ acceptanceIds: [] })];

    expect(passing(named, reacted, true)).toEqual(["m1"]);
    expect(passing(named, reacted, false)).toEqual([]);
  });

  it("never counts a reaction from Reintersect or an unknown reactor", () => {
    const reacted = [
      say("m1", "kai", "let's move the weekly sync to thursdays", {
        reactions: [{ emoji: "\u{1F44D}", actorIds: ["reintersect", "unknown"] }],
      }),
    ];

    expect(passing([proposal({ acceptanceIds: [] })], reacted, true)).toEqual([]);
  });

  it("dates a reaction-only agreement at the reaction, so earlier pushback doesn't block it", () => {
    const reacted = [
      say("m1", "kai", "let's move the weekly sync to thursdays", {
        reactions: [{ emoji: "\u{1F44D}", actorIds: ["theo"] }],
      }),
      say("m2", "ada", "hmm, not sure thursdays work"),
    ];
    const [agreed] = agreedProposals({
      output: { proposals: [proposal({ acceptanceIds: [], objectionIds: ["m2"] })] },
      messages: reacted,
      reactions: [
        { messageId: "m1", emoji: "\u{1F44D}", actorId: "theo", atMs: START + 5 * 60_000 },
      ],
    });

    expect(agreed?.reachedAtMs).toBe(START + 5 * 60_000);
  });

  it("dates an agreement at its last acceptance", () => {
    const [agreed] = agreedProposals({
      output: { proposals: [proposal({ acceptanceIds: ["m2"] })] },
      messages: MESSAGES,
    });

    expect(agreed?.reachedAtMs).toBe(START + 2 * 60_000);
  });

  it("turns down a reaction-only acceptance once anyone objects after the proposal", () => {
    const reacted = [
      say("m1", "kai", "let's move the weekly sync to thursdays", {
        reactions: [{ emoji: "\u{1F44D}", actorIds: ["theo"] }],
      }),
      say("m2", "ada", "not thursdays please"),
    ];

    expect(passing([proposal({ acceptanceIds: [], objectionIds: ["m2"] })], reacted, true)).toEqual(
      [],
    );
  });

  it("returns passing proposals in message order, whatever order the answer lists them in", () => {
    const answered = [
      ...MESSAGES,
      say("m6", "noor", "let's park the invite bot until next quarter"),
      say("m7", "theo", "agreed, park it"),
    ];

    expect(
      passing(
        [proposal({ proposalId: "m6", kind: "defer", acceptanceIds: ["m7"] }), proposal()],
        answered,
      ),
    ).toEqual(["m1", "m6"]);
  });

  it("builds the agreement with the proposal first and the acceptances in message order", () => {
    const answered = [...MESSAGES, say("m6", "ada", "fine by me")];
    const [agreed] = agreedProposals({
      output: { proposals: [proposal({ acceptanceIds: ["m6", "m2", "m2"] })] },
      messages: answered,
    });

    expect(agreed?.candidate).toMatchObject({
      proposalId: "m1",
      proposerId: "kai",
      supporters: ["theo", "ada"],
      evidenceMessageIds: ["m1", "m2", "m6"],
      disputed: false,
    });
  });
});
