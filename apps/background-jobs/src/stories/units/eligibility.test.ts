import type { DmWindow, DmWindowMessage } from "./dmWindow.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  agentChatEligibility,
  callEligibility,
  codingSessionEligibility,
  conversationEligibility,
  dmWindowEligibility,
} from "./eligibility.ts";
import { StoryUnitEligibility, type StoryUnitIneligibleReason } from "./types.ts";

const ELIGIBLE = StoryUnitEligibility.Eligible();

const ineligible = (reason: StoryUnitIneligibleReason) =>
  StoryUnitEligibility.Ineligible({ reason });

const PAIR = { memberAId: "alice", memberBId: "bob" };

const SELF = { memberAId: "alice", memberBId: "alice" };

const SIX_WORDS = "shipped the digest fix to staging";

interface DmLine {
  readonly authorId: string;
  readonly text: string;
}

const dmWindow = (lines: Array.NonEmptyReadonlyArray<DmLine>): DmWindow => ({
  firstMessageId: "m0",
  startedAtMs: 0,
  lastAtMs: lines.length - 1,
  messages: Array.map(
    lines,
    ({ authorId, text }, index): DmWindowMessage => ({
      id: `m${index}`,
      authorId,
      atMs: index,
      text,
    }),
  ),
});

describe("conversationEligibility", () => {
  it("never counts a merged conversation", () => {
    expect(conversationEligibility({ merged: true })).toStrictEqual(
      ineligible("mergedConversation"),
    );
  });

  it("counts every other conversation whatever its size", () => {
    expect(conversationEligibility({ merged: false })).toStrictEqual(ELIGIBLE);
  });
});

describe("callEligibility", () => {
  it("needs a summary", () => {
    expect(callEligibility({ summarized: false })).toStrictEqual(ineligible("noSummary"));
  });

  it("counts any summarized call, however short or small", () => {
    expect(callEligibility({ summarized: true })).toStrictEqual(ELIGIBLE);
  });
});

describe("dmWindowEligibility", () => {
  it("counts two messages when both people said something and the window has twelve words", () => {
    expect(
      dmWindowEligibility(
        dmWindow([
          { authorId: "alice", text: SIX_WORDS },
          { authorId: "bob", text: SIX_WORDS },
        ]),
        PAIR,
      ),
    ).toStrictEqual(ELIGIBLE);
  });

  it("needs two messages", () => {
    expect(
      dmWindowEligibility(
        dmWindow([{ authorId: "alice", text: `${SIX_WORDS} ${SIX_WORDS} ${SIX_WORDS}` }]),
        PAIR,
      ),
    ).toStrictEqual(ineligible("fewMessages"));
  });

  it("is one sided when the other person never wrote", () => {
    expect(
      dmWindowEligibility(
        dmWindow([
          { authorId: "alice", text: SIX_WORDS },
          { authorId: "alice", text: SIX_WORDS },
        ]),
        PAIR,
      ),
    ).toStrictEqual(ineligible("oneSided"));
  });

  it("is one sided when the other person only greeted", () => {
    expect(
      dmWindowEligibility(
        dmWindow([
          { authorId: "alice", text: `${SIX_WORDS} ${SIX_WORDS}` },
          { authorId: "bob", text: "hey thanks lol" },
        ]),
        PAIR,
      ),
    ).toStrictEqual(ineligible("oneSided"));
  });

  it("counts notes to yourself on your own words", () => {
    expect(
      dmWindowEligibility(
        dmWindow([
          { authorId: "alice", text: SIX_WORDS },
          { authorId: "alice", text: SIX_WORDS },
        ]),
        SELF,
      ),
    ).toStrictEqual(ELIGIBLE);
  });

  it("needs a self note to say something too", () => {
    expect(
      dmWindowEligibility(
        dmWindow([
          { authorId: "alice", text: "ok" },
          { authorId: "alice", text: "thanks" },
        ]),
        SELF,
      ),
    ).toStrictEqual(ineligible("oneSided"));
  });

  it("needs twelve words once greetings are dropped", () => {
    expect(
      dmWindowEligibility(
        dmWindow([
          { authorId: "alice", text: `hey ${SIX_WORDS}` },
          { authorId: "bob", text: "thanks shipped the digest fix today" },
        ]),
        PAIR,
      ),
    ).toStrictEqual(ineligible("fewWords"));
  });
});

describe("agentChatEligibility", () => {
  it("never counts a deleted chat", () => {
    expect(
      agentChatEligibility({ deleted: true, purpose: "execute", answered: true }),
    ).toStrictEqual(ineligible("deletedChat"));
  });

  it("counts any execute chat, answered or not", () => {
    expect(
      agentChatEligibility({ deleted: false, purpose: "execute", answered: false }),
    ).toStrictEqual(ELIGIBLE);
  });

  it("counts a chat from its first answered prompt", () => {
    expect(agentChatEligibility({ deleted: false, purpose: "chat", answered: true })).toStrictEqual(
      ELIGIBLE,
    );
    expect(
      agentChatEligibility({ deleted: false, purpose: "chat", answered: false }),
    ).toStrictEqual(ineligible("unanswered"));
  });
});

describe("codingSessionEligibility", () => {
  it("counts a session from its first prompt that got a response", () => {
    expect(codingSessionEligibility({ prompted: true, answered: true })).toStrictEqual(ELIGIBLE);
    expect(codingSessionEligibility({ prompted: true, answered: false })).toStrictEqual(
      ineligible("unanswered"),
    );
  });

  it("never counts a session without a prompt the person wrote, answered or not", () => {
    expect(codingSessionEligibility({ prompted: false, answered: true })).toStrictEqual(
      ineligible("noPrompt"),
    );
    expect(codingSessionEligibility({ prompted: false, answered: false })).toStrictEqual(
      ineligible("noPrompt"),
    );
  });
});
