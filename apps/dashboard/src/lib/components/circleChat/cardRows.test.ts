import type {
  CircleChatBoardRow,
  CircleChatCardRow,
  CircleChatCatchUpRow,
  CircleChatConversationRow,
  CircleChatNudgeRow,
} from "@reintersect/zero";
import type { CardDetailSource, CardSummarySource, NudgeSource } from "./rowSources";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  type CardOptions,
  cardRow,
  citedRow,
  type FixturePerson,
  memberIdOf,
  memberRow,
  nudgeRow,
} from "$lib/story/chatPlayground/chatRowFixtures";
import { agreedNudges, cardDetail, conversationCard, loopStripCounts } from "./cardRows";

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

  it("leaves Discussing out of an unengaged conversation's history and keeps the rest", () => {
    const detail = cardDetail(
      card({
        phase: "discussing",
        engaged: false,
        statusChanges: [
          {
            id: "change-2",
            fromPhase: "quiet",
            toPhase: "discussing",
            toStatusId: null,
            source: "machine",
            waitingOnMemberIds: [],
            createdAt: AT,
          },
          {
            id: "change-1",
            fromPhase: "discussing",
            toPhase: "quiet",
            toStatusId: null,
            source: "machine",
            waitingOnMemberIds: [],
            createdAt: AT - HOUR,
          },
        ],
      }),
      CONTEXT,
    );

    expect(detail.card.status).toMatchObject({ phase: "discussing", engaged: false });
    expect(detail.history.map(({ status }) => status.phase)).toStrictEqual(["quiet"]);
  });
});

describe("external waits", () => {
  const externalWaits = [
    {
      id: "wait-sam",
      why: "Theo asked Sam to confirm the seat count",
      since: AT - HOUR,
      probable: false,
      person: { id: "person-sam", name: "Sam Lee", kind: "external" as const },
    },
    {
      id: "wait-member",
      why: "A member wait is not an outside wait",
      since: AT - HOUR,
      probable: false,
      person: { id: "person-ada", name: "Ada Okafor", kind: "member" as const },
    },
  ];

  it("lists outside people after the members it waits on", () => {
    const result = conversationCard({ ...card(), externalWaits }, CONTEXT);

    expect(
      result.status.waitingOn.map(({ shortName, personId }) => [shortName, personId ?? null]),
    ).toStrictEqual([
      ["Theo", null],
      ["Sam Lee", "person-sam"],
    ]);
  });

  it("carries the open outside waits on the card so the pane paints them with it", () => {
    expect(conversationCard({ ...card(), externalWaits }, CONTEXT).externalWaits).toStrictEqual([
      {
        id: "wait-sam",
        personId: "person-sam",
        name: "Sam Lee",
        why: "Theo asked Sam to confirm the seat count",
        since: AT - HOUR,
        conversationTitle: null,
        probable: false,
      },
    ]);
    expect(conversationCard(card(), CONTEXT).externalWaits).toStrictEqual([]);
  });

  it("adds open outside waits to the current status, not to a past one with no wait then", () => {
    const detail = cardDetail(
      {
        ...card({
          statusChanges: [
            {
              id: "change-2",
              fromPhase: "discussing",
              toPhase: "waiting",
              toStatusId: null,
              source: "machine",
              waitingOnMemberIds: [memberIdOf("theo")],
              createdAt: AT,
            },
            {
              id: "change-1",
              fromPhase: null,
              toPhase: "waiting",
              toStatusId: null,
              source: "machine",
              waitingOnMemberIds: [memberIdOf("theo")],
              createdAt: AT - 2 * HOUR,
            },
          ],
        }),
        externalWaits,
      },
      CONTEXT,
    );

    expect(detail.history.map(({ status }) => status.waitingOn.length)).toStrictEqual([2, 1]);
    expect(detail.card.status.waitingOn.map(({ shortName }) => shortName)).toStrictEqual([
      "Theo",
      "Sam Lee",
    ]);
  });
});

describe("external waits in the status history", () => {
  const samWait = (resolvedAt: number | null) => ({
    id: "wait-sam",
    why: "Confirm the final number of pilot seats by Thursday",
    since: AT - HOUR,
    resolvedAt,
    probable: true,
    person: { id: "person-sam", name: "Sam Patel", kind: "external" as const },
  });
  const changes = (resolvedAt: number | null) => {
    const waitsOnCard = { externalWaits: [samWait(resolvedAt)] };

    return [
      {
        id: "change-2",
        fromPhase: "waiting" as const,
        toPhase: "discussing" as const,
        toStatusId: null,
        source: "machine" as const,
        waitingOnMemberIds: [],
        createdAt: AT + HOUR,
        card: waitsOnCard,
      },
      {
        id: "change-1",
        fromPhase: "discussing" as const,
        toPhase: "waiting" as const,
        toStatusId: null,
        source: "machine" as const,
        waitingOnMemberIds: [],
        createdAt: AT,
        card: waitsOnCard,
      },
    ];
  };
  const waitedOn = (resolvedAt: number | null) =>
    cardDetail(
      card({ phase: "discussing", members: [], statusChanges: changes(resolvedAt) }),
      CONTEXT,
    ).history.map(({ status }) => status.waitingOn.map(({ shortName }) => shortName));

  it("keeps the outside person on the Waiting change after their wait is answered", () => {
    expect(waitedOn(AT + HOUR)).toStrictEqual([[], ["Sam Patel"]]);
  });

  it("names them while the wait is still open too", () => {
    expect(waitedOn(null)).toStrictEqual([["Sam Patel"], ["Sam Patel"]]);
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
    expectTypeOf<CircleChatConversationRow>().toExtend<CardSummarySource>();
    expectTypeOf<CircleChatBoardRow>().toExtend<CardSummarySource>();
    expectTypeOf<CircleChatCatchUpRow>().toExtend<CardSummarySource>();
    expectTypeOf<CircleChatCardRow>().toExtend<CardDetailSource>();
    expectTypeOf<CircleChatNudgeRow>().toExtend<NudgeSource>();
  });
});
