/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type {
  CircleChatBoardRow,
  CircleChatCardRow,
  CircleChatCatchUpRow,
  CircleChatConversationRow,
  CircleChatNudgeRow,
} from "@reintersect/zero";
import type { CardDetailSource, CardSummarySource, NudgeSource } from "./rowSources";
import { agreedNudges, cardDetail, conversationCard, loopStripCounts } from "./cardRows";
import {
  type CardOptions,
  cardRow,
  citedRow,
  type FixturePerson,
  memberIdOf,
  memberRow,
  nudgeRow,
} from "./chatRowFixtures";

jest.mock("@reintersect/effect/schema", () => jest.requireActual("./jestMocks").effectSchemaMock());
jest.mock("@reintersect/zero/helpers", () => jest.requireActual("./jestMocks").zeroHelpersMock());
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("./jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("./jestMocks").tiptapValidatorsMock(),
);

const ADA: FixturePerson = { id: "ada", name: "Ada Okafor", kind: "member" };
const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const THEO: FixturePerson = { id: "theo", name: "Theo Lindqvist", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("theo"), teamSlug: "launch" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const member = (person: FixturePerson, waitingOn: boolean) => ({
  memberId: memberIdOf(person.id),
  participant: true,
  waitingOn,
  member: memberRow(person),
});

const card = (overrides: Partial<CardOptions> = {}): CardDetailSource =>
  cardRow({
    conversation: "sso-doc",
    title: "SSO doc for Hexclave",
    titleSource: "machine",
    phase: "waiting",
    phaseSource: "machine",
    phaseChangedAt: AT,
    createdAt: AT,
    lastMessageAt: AT,
    whereStands: "Ada handed the SSO doc to Theo for Thursday.",
    starter: ADA,
    members: [member(ADA, false), member(THEO, true)],
    statusChanges: [],
    commentCount: 5,
    agreed: null,
    decided: false,
    ...overrides,
  });

describe("conversationCard", () => {
  it("names who it waits on, who's in it and where it lives", () => {
    const result = conversationCard(card(), CONTEXT);

    expect(result).toMatchObject({
      postId: "post-sso-doc",
      kind: "message",
      title: "SSO doc for Hexclave",
      whereStands: "Ada handed the SSO doc to Theo for Thursday.",
      whereStandsWhy: null,
      messageCount: 5,
      href: "/circles/launch/conversation/post-sso-doc",
      startedBy: { shortName: "Ada" },
    });
    expect(result.status.waitingOn.map(({ isViewer }) => isViewer)).toStrictEqual([true]);
    expect(result.participants.map(({ shortName }) => shortName)).toStrictEqual(["Ada", "Theo"]);
  });

  it("reads a conversation with a Decision as a decision", () => {
    expect(conversationCard(card({ decided: true, phase: "decided" }), CONTEXT).kind).toBe(
      "decision",
    );
  });

  it("counts messages from the post's counts row, or its legacy column before it has one", () => {
    const base = card();
    const legacy: CardDetailSource = {
      ...base,
      post: base.post && { ...base.post, legacyCommentCount: 7, legacyEventCount: 7, counts: null },
    };

    expect(conversationCard(legacy, CONTEXT).messageCount).toBe(7);
    expect(conversationCard({ ...base, post: undefined }, CONTEXT).messageCount).toBe(0);
  });
});

describe("conversationCard line", () => {
  const LINE = "Ada handed the SSO doc to Theo for Thursday.";

  it("shows the line once it is worth showing and the conversation is engaged", () => {
    expect(conversationCard(card(), CONTEXT).whereStands).toBe(LINE);
  });

  it("hides a line that only restates the title or the status", () => {
    expect(conversationCard(card({ lineShown: false }), CONTEXT).whereStands).toBeNull();
  });

  it("hides every line until the conversation is engaged", () => {
    expect(conversationCard(card({ engaged: false }), CONTEXT).whereStands).toBeNull();
    expect(
      conversationCard(card({ engaged: false, lineShown: false }), CONTEXT).whereStands,
    ).toBeNull();
  });

  it("keeps the hidden line out of the pane's detail too", () => {
    expect(cardDetail(card({ lineShown: false }), CONTEXT).card.whereStands).toBeNull();
  });
});

describe("conversationCard linePending", () => {
  const pendingAt = (now: number, overrides: Partial<CardOptions> = {}) =>
    conversationCard(card({ whereStands: null, ...overrides }), { ...CONTEXT, now }).linePending;

  it("expects the line while a new conversation has none yet", () => {
    expect(pendingAt(AT)).toBe(true);
    expect(pendingAt(AT + 2 * MINUTE)).toBe(true);
    expect(pendingAt(AT + MINUTE, { whereStands: "   " })).toBe(true);
  });

  it("stops expecting it once the window has passed", () => {
    expect(pendingAt(AT + 3 * MINUTE)).toBe(false);
    expect(pendingAt(AT + HOUR)).toBe(false);
  });

  it("never expects it once the line is written", () => {
    expect(pendingAt(AT + MINUTE, { whereStands: "Ada handed it to Theo." })).toBe(false);
  });

  it("never expects a line for a conversation that isn't engaged", () => {
    expect(pendingAt(AT, { engaged: false })).toBe(false);
  });

  it("carries the clock through the pane's detail", () => {
    const detail = (now: number) =>
      cardDetail(card({ whereStands: null }), { ...CONTEXT, now }).card.linePending;

    expect(detail(AT + MINUTE)).toBe(true);
    expect(detail(AT + 5 * MINUTE)).toBe(false);
  });
});

describe("cardDetail", () => {
  it("builds the history newest first, each with its own why", () => {
    const detail = cardDetail(
      card({
        phase: "waiting",
        phaseSource: "person",
        statusChanges: [
          {
            id: "change-2",
            fromPhase: "discussing",
            toPhase: "waiting",
            toStatusId: null,
            source: "person",
            waitingOnMemberIds: [memberIdOf("theo")],
            createdAt: AT,
            actorMember: memberRow(ADA),
            whyMessage: citedRow({
              id: "m-9",
              person: ADA,
              text: "@Theo can you send Hexclave the SSO doc?",
              createdAt: AT,
            }),
          },
          {
            id: "change-1",
            fromPhase: null,
            toPhase: "discussing",
            toStatusId: null,
            source: "machine",
            waitingOnMemberIds: [],
            createdAt: AT - HOUR,
          },
        ],
      }),
      CONTEXT,
    );

    expect(detail.card.status.setBy).toMatchObject({
      kind: "person",
      author: { shortName: "Ada" },
    });
    expect(detail.card.status.why?.snippet).toBe("@Theo can you send Hexclave the SSO doc?");
    expect(detail.history.map(({ status }) => status.phase)).toStrictEqual([
      "waiting",
      "discussing",
    ]);
    expect(detail.history[0]?.status.waitingOn.map(({ shortName }) => shortName)).toStrictEqual([
      "Theo",
    ]);
    expect(detail.history[1]?.previousPhase).toBeNull();
  });
});

describe("cardDetail provenance", () => {
  it("tells a hand-set Waiting from a detected wait for an answer, with the cause", () => {
    const detail = cardDetail(
      {
        ...card({
          phase: "waiting",
          phaseSource: "machine",
          members: [member(ADA, false), member(THEO, false)],
          statusChanges: [
            {
              id: "change-2",
              fromPhase: "waiting",
              toPhase: "waiting",
              toStatusId: null,
              source: "machine",
              cause: "rules",
              waitingOnMemberIds: [],
              waitingOnRoom: true,
              createdAt: AT,
            },
            {
              id: "change-1",
              fromPhase: "discussing",
              toPhase: "waiting",
              toStatusId: null,
              source: "person",
              cause: "person",
              waitingOnMemberIds: [],
              waitingOnRoom: false,
              createdAt: AT - HOUR,
              actorMember: memberRow(ADA),
            },
          ],
        }),
        waitingOnRoom: true,
      },
      CONTEXT,
    );

    expect(detail.card.status).toMatchObject({
      waitingOnRoom: true,
      setBy: { kind: "machine", cause: "rules" },
    });
    expect(detail.history.map(({ status }) => [status.waitingOnRoom, status.setBy.kind])).toEqual([
      [true, "machine"],
      [false, "person"],
    ]);
  });
});

describe("agreedNudges", () => {
  it("drops the ones the viewer dismissed", () => {
    const agreedMessage = citedRow({ id: "m-52", person: ADA, text: "agreed?", createdAt: AT });
    const agreed = card({
      conversation: "team-price",
      phase: "agreed",
      agreed: { statement: "15 a seat", messageId: "m-52", at: AT },
    });
    const dismissed = card({ conversation: "hero-copy", phase: "agreed" });

    expect(
      agreedNudges(
        [
          nudgeRow(agreed, { agreedMessage, dismissed: false }),
          nudgeRow(dismissed, { agreedMessage, dismissed: true }),
        ],
        CONTEXT.viewerId,
      ),
    ).toMatchObject([
      { postId: "post-team-price", statement: "15 a seat", anchorMessageId: "m-52", agreedAt: AT },
    ]);
  });
});

describe("loopStripCounts", () => {
  it("counts what changed since the last visit for this viewer", () => {
    const since = AT - HOUR;
    const counts = loopStripCounts({
      since,
      viewerId: CONTEXT.viewerId,
      rows: [
        card(),
        card({ conversation: "team-price", phase: "agreed", members: [member(KAI, false)] }),
        card({ conversation: "old-done", phase: "done", createdAt: since - HOUR, members: [] }),
      ],
    });

    expect(counts.counts).toStrictEqual({ waitingOnYou: 1, agreed: 1, new: 2, done: 1 });
    expect(counts.conversationIds.waitingOnYou).toStrictEqual(["post-sso-doc"]);
  });
});

describe("source types", () => {
  it("accept the real card rows", () => {
    const accepts = {
      conversation: (row: CircleChatConversationRow): CardSummarySource => row,
      board: (row: CircleChatBoardRow): CardSummarySource => row,
      catchUp: (row: CircleChatCatchUpRow): CardSummarySource => row,
      card: (row: CircleChatCardRow): CardDetailSource => row,
      nudge: (row: CircleChatNudgeRow): NudgeSource => row,
    };

    expect(Object.keys(accepts)).toHaveLength(5);
  });
});
