/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { JSONContent } from "@tiptap/core";
import type { ConversationCard, StatusHistoryItem } from "@/components/chat/model/cardTypes";
import type { ChatAuthor, ConversationPhase } from "@/components/chat/model/types";
import { conversationCard } from "@/components/chat/model/cardRows";
import {
  actorIdOf,
  actorRow,
  cardRow,
  type FixturePerson,
  memberIdOf,
  memberRow,
} from "@/components/chat/model/chatRowFixtures";
import {
  agreedStatementFor,
  paneAgreement,
  paneDecision,
  paneDecisionBody,
  paneOpening,
  panePeople,
  renewsAgreement,
} from "./paneRows";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);

const ADA: FixturePerson = { id: "ada", name: "Ada Okafor", kind: "member" };
const KAI: FixturePerson = { id: "kai", name: "Kai Brennan", kind: "member" };
const MIRA: FixturePerson = { id: "mira", name: "Mira Shah", kind: "member" };
const CONTEXT = { viewerId: memberIdOf("kai"), teamSlug: "platform" };
const AT = Date.parse("2026-10-05T09:00:00.000Z");

const textDoc = (text: string): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: text === "" ? [] : [{ type: "text", text }] }],
});

const member = (person: FixturePerson, participant: boolean, waitingOn: boolean) => ({
  memberId: memberIdOf(person.id),
  participant,
  waitingOn,
  member: memberRow(person),
});

const card = (): ConversationCard =>
  conversationCard(
    cardRow({
      conversation: "webhook-secret",
      title: "Rotate the Stripe webhook secret",
      titleSource: "machine",
      phase: "waiting",
      phaseSource: "machine",
      phaseChangedAt: AT,
      createdAt: AT,
      lastMessageAt: AT,
      whereStands: null,
      starter: ADA,
      members: [member(ADA, true, false), member(MIRA, true, false), member(KAI, false, true)],
      statusChanges: [],
      commentCount: 4,
      agreed: null,
      decided: false,
    }),
    CONTEXT,
  );

const names = (people: ReadonlyArray<{ readonly author: ChatAuthor }>) =>
  people.map(({ author }) => author.shortName);

describe("panePeople", () => {
  it("lists who it's waiting on first, then who started it, then everyone else", () => {
    const people = panePeople(card());

    expect(names(people)).toEqual(["Kai", "Ada", "Mira"]);
    expect(people.map(({ waiting, started }) => [waiting, started])).toEqual([
      [true, false],
      [false, true],
      [false, false],
    ]);
  });
});

describe("paneOpening", () => {
  const post = {
    id: "post-legacy",
    content: textDoc("Everything that has to be true before we publish on Tuesday."),
    authorId: actorIdOf(ADA),
    author: actorRow(ADA),
    createdAt: AT,
    updatedAt: AT + 1,
    fromChat: false,
  };

  it("shows the opening of a conversation that started as a post", () => {
    const opening = paneOpening(post, CONTEXT);

    expect(opening?.author.shortName).toBe("Ada");
    expect(opening?.memoKey).toBe(`post-legacy:${AT + 1}`);
  });

  it("shows nothing for a conversation Reintersect made from the chat or an empty body", () => {
    expect(paneOpening({ ...post, fromChat: true }, CONTEXT)).toBeNull();
    expect(paneOpening({ ...post, content: textDoc("") }, CONTEXT)).toBeNull();
    expect(paneOpening(undefined, CONTEXT)).toBeNull();
  });
});

describe("paneDecision", () => {
  it("links the current Decision when there is one", () => {
    expect(
      paneDecision({ currentDecision: { id: "decision-1", titleText: "Rotate it this week" } }),
    ).toEqual({ id: "decision-1", title: "Rotate it this week" });
    expect(paneDecision({ currentDecision: undefined })).toBeNull();
  });
});

describe("paneDecisionBody", () => {
  it("carries the title, the statement and the full document of the current Decision", () => {
    const body = paneDecisionBody({
      currentDecision: {
        id: "decision-1",
        titleText: "Rotate it this week",
        summaryText: "Kai rotates the secret on Thursday.",
        document: textDoc("Kai rotates the secret on Thursday and moves it to Infisical."),
        updatedAt: AT,
      },
    });

    expect(body).toMatchObject({
      id: "decision-1",
      title: "Rotate it this week",
      statement: "Kai rotates the secret on Thursday.",
      updatedAt: AT,
    });
    expect(body?.document.type).toBe("doc");
  });

  it("falls back to an empty document when the stored one isn't valid", () => {
    expect(
      paneDecisionBody({
        currentDecision: {
          id: "decision-1",
          titleText: "Rotate it",
          summaryText: "",
          document: "not a document",
          updatedAt: AT,
        },
      })?.document,
    ).toEqual({ type: "doc", content: [] });
    expect(paneDecisionBody(undefined)).toBeNull();
  });
});

describe("agreements", () => {
  const item = (
    previousPhase: ConversationPhase | null,
    phase: ConversationPhase,
    changedAt: number,
  ): StatusHistoryItem => ({
    id: `change-${changedAt}`,
    previousPhase,
    status: {
      phase,
      engaged: true,
      circleStatusId: null,
      label: null,
      icon: null,
      waitingOn: [],
      waitingOnRoom: false,
      setBy: { kind: "machine", cause: null },
      why: null,
      changedAt,
    },
  });

  it("reads the agreement a conversation holds now", () => {
    expect(paneAgreement({ agreedStatement: "Ship it on Monday", agreedAt: AT })).toEqual({
      statement: "Ship it on Monday",
      at: AT,
    });
    expect(paneAgreement({ agreedStatement: "", agreedAt: AT })).toBeNull();
    expect(paneAgreement({ agreedStatement: "Ship it", agreedAt: null })).toBeNull();
    expect(paneAgreement(undefined)).toBeNull();
  });

  it("calls an Agreed to Agreed change a renewal and nothing else", () => {
    expect(renewsAgreement(item("agreed", "agreed", AT))).toBe(true);
    expect(renewsAgreement(item("discussing", "agreed", AT))).toBe(false);
    expect(renewsAgreement(item("agreed", "doing", AT))).toBe(false);
  });

  it("shows the statement only on the change that set the current agreement", () => {
    const agreement = { statement: "Ship it on Monday", at: AT };

    expect(agreedStatementFor(item("agreed", "agreed", AT), agreement)).toBe("Ship it on Monday");
    expect(agreedStatementFor(item("agreed", "agreed", AT - 1), agreement)).toBeNull();
    expect(agreedStatementFor(item("agreed", "agreed", AT), null)).toBeNull();
  });
});
