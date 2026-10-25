import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import {
  cardRepairPrompt,
  dmSettledPrompt,
  LineAnswerSchema,
  linePrompt,
  SettledAnswerSchema,
  settledPrompt,
  statusPrompt,
  TitleAnswerSchema,
  titlePrompt,
} from "@reintersect/background-jobs/modelContracts";
import {
  cardLineViolations,
  cardTitleViolations,
  StatusOutputSchema,
} from "@reintersect/chat-structuring/contract";
import {
  actOver,
  agreedProposals,
  anchoredAgreement,
  DEFAULT_STATUS_SET,
  settledViolations,
  statusViolations,
} from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  answerFrom,
  chatMessage,
  conversationCard,
  minutesAfter,
  PEOPLE,
  refusalFrom,
} from "./modelTestKit";

const AT = minutesAfter(60);

const NOT_AGREED_YET = {
  phase: "discussing",
  phaseSource: "machine",
  phaseChangedAtMs: 0,
  agreedMessageId: null,
  agreedAtMs: null,
} as const;

const PROPOSAL = chatMessage({ id: "m-1", text: "Let's ship the beta on Friday" });

const ACCEPTANCE = chatMessage({
  id: "m-2",
  authorId: "kai",
  text: "Agreed, let's do it",
  createdAt: minutesAfter(1),
});

const cardInput = (messages: ReadonlyArray<ChatMessage>, title = "") => ({
  card: conversationCard({ id: "post-1", title }),
  messages,
  people: PEOPLE,
  at: AT,
});

const titleOf = (messages: ReadonlyArray<ChatMessage>, title = "") =>
  answerFrom({
    model: "reintersect-e2e/title",
    prompt: titlePrompt(cardInput(messages, title)),
    schema: TitleAnswerSchema,
  }).title;

const statusOf = (messages: ReadonlyArray<ChatMessage>) =>
  answerFrom({
    model: "reintersect-e2e/status",
    prompt: statusPrompt(cardInput(messages), DEFAULT_STATUS_SET),
    schema: StatusOutputSchema,
  });

const settledOf = (messages: ReadonlyArray<ChatMessage>) =>
  answerFrom({
    model: "reintersect-e2e/settled",
    prompt: settledPrompt(cardInput(messages)),
    schema: SettledAnswerSchema,
  });

describe("the fake card answers", () => {
  it("titles a conversation from its first message, or keeps the title it has", () => {
    const fresh = titleOf([PROPOSAL, ACCEPTANCE]);
    const kept = titleOf([PROPOSAL, ACCEPTANCE], "Offsite budget needs approval this week");
    const shouted = titleOf([
      chatMessage({ id: "m-1", text: "Launch Checklist For The Big Release." }),
    ]);

    expect(fresh).toBe("Let's ship the beta on Friday");
    expect(kept).toBe("Offsite budget needs approval this week");
    expect(shouted).toBe("Launch checklist for the big release");
    expect(Array.flatMap([fresh, kept, shouted], cardTitleViolations)).toEqual([]);
  });

  it("says where a conversation stands with its latest message", () => {
    const { line, show } = answerFrom({
      model: "reintersect-e2e/line",
      prompt: linePrompt({ ...cardInput([PROPOSAL, ACCEPTANCE]), events: [] }),
      schema: LineAnswerSchema,
    });

    expect(line).toBe("Latest: Agreed, let's do it");
    expect(show).toBe(true);
    expect(cardLineViolations(line)).toEqual([]);
  });

  it("waits on the person an inline reply asks, until they write again", () => {
    const offer = chatMessage({ id: "m-1", text: "I can take the venue booking" });
    const ask = chatMessage({
      id: "m-2",
      authorId: "kai",
      text: "which venue do you prefer?",
      replyToId: "m-1",
      createdAt: minutesAfter(1),
    });
    const answer = chatMessage({
      id: "m-3",
      text: "the one by the river",
      createdAt: minutesAfter(2),
    });
    const waiting = statusOf([offer, ask]);

    expect(waiting).toEqual({
      statusId: "waiting",
      waitingOn: ["maya"],
      waitingOnRoom: false,
      evidenceMessageIds: ["m-2"],
      confidence: 0.95,
      relayed: [],
    });
    expect(
      statusViolations({ output: waiting, statusSet: DEFAULT_STATUS_SET, messages: [offer, ask] }),
    ).toEqual([]);
    expect(statusOf([offer, ask, answer])).toEqual({
      statusId: "discussing",
      waitingOn: [],
      waitingOnRoom: false,
      evidenceMessageIds: [],
      confidence: 0.95,
      relayed: [],
    });
  });

  it("calls a proposal agreed when someone else accepts it, in a way the worker can anchor", () => {
    const messages = Array.make(PROPOSAL, ACCEPTANCE);
    const output = settledOf(messages);
    const standing = { acted: actOver(messages), state: NOT_AGREED_YET, cleared: Option.none() };

    expect(output).toEqual({
      proposals: [
        {
          proposalId: "m-1",
          kind: "plan",
          commits: true,
          acceptanceIds: ["m-2"],
          objectionIds: [],
          statement: "Let's ship the beta on Friday",
        },
      ],
    });
    expect(settledViolations({ output, messages })).toEqual([]);

    const anchor = anchoredAgreement({ ...standing, output });

    expect(Option.getOrNull(Option.map(anchor, ({ candidate }) => candidate.proposalId))).toBe(
      "m-1",
    );
  });

  it("does not call it agreed after an objection, or when only the proposer speaks", () => {
    const objection = chatMessage({
      id: "m-3",
      text: "wait, legal has not signed off",
      createdAt: minutesAfter(2),
    });
    const ownYes = chatMessage({
      id: "m-2",
      text: "sounds good to me",
      createdAt: minutesAfter(1),
    });
    const objected = settledOf([PROPOSAL, ACCEPTANCE, objection]);

    expect(objected).toMatchObject({ proposals: [{ objectionIds: ["m-3"] }] });
    expect(
      agreedProposals({ output: objected, messages: [PROPOSAL, ACCEPTANCE, objection] }),
    ).toEqual([]);
    expect(settledOf([PROPOSAL, ownYes])).toEqual({ proposals: [] });
  });

  it("answers the direct conversation Agreed prompt the same way", () => {
    expect(
      answerFrom({
        model: "reintersect-e2e/settled",
        prompt: dmSettledPrompt({ messages: [PROPOSAL, ACCEPTANCE], people: PEOPLE }),
        schema: SettledAnswerSchema,
      }),
    ).toMatchObject({ proposals: [{ proposalId: "m-1", acceptanceIds: ["m-2"] }] });
  });

  it("reads the same transcript from a repair prompt", () => {
    const prompt = settledPrompt(cardInput([PROPOSAL, ACCEPTANCE]));
    const first = settledOf([PROPOSAL, ACCEPTANCE]);

    expect(
      answerFrom({
        model: "reintersect-e2e/settled",
        prompt: cardRepairPrompt({ prompt, previous: first, problems: ["It is too long"] }),
        schema: SettledAnswerSchema,
      }),
    ).toEqual(first);
  });

  it("refuses a status prompt that lists no status ids", () => {
    expect(
      refusalFrom({
        model: "reintersect-e2e/status",
        prompt: "Where does it stand?\n\nMessages:\n[m-1] Maya Okafor (maya): hello there",
        schema: StatusOutputSchema,
      }),
    ).toEqual({
      status: 400,
      message:
        "The e2e model recognised status but could not read its prompt: no discussing status id in the list of status ids",
    });
  });
});
