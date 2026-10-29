import type { HomeBriefEvent } from "@reintersect/effect/schema";
import {
  HomeBriefModelOutputSchema,
  homeBriefEventHandles,
  homeBriefPrompt,
} from "@reintersect/background-jobs/modelContracts";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { answerFrom, BASE_MS, refusalFrom } from "./modelTestKit";

const HOME_BRIEF_MODEL = "openai/gpt-6-luna";

const SOURCES = { participantIds: [], messageCount: 1, messageIds: [], agentKind: null };

const IN_PRODUCT = { circleId: "circle-product", circleName: "Product", at: BASE_MS };

const EVENTS: ReadonlyArray<HomeBriefEvent> = [
  {
    ...SOURCES,
    _tag: "agentRun",
    id: "run-1",
    conversationId: "chat-1",
    title: "Rate limits",
    circleId: null,
    circleName: null,
    agentKind: "claudeCode",
    outcome: "changes",
    outcomeLine: "Opened PR #12 in reintersect/api.",
    at: BASE_MS,
  },
  {
    ...SOURCES,
    ...IN_PRODUCT,
    _tag: "decided",
    id: "change-1",
    postId: "post-pricing",
    title: "Pricing",
    actorName: "Kai",
    messageId: null,
  },
  {
    ...SOURCES,
    ...IN_PRODUCT,
    _tag: "agreed",
    id: "change-2",
    postId: "post-launch",
    title: "Launch date",
    messageId: null,
  },
  {
    ...SOURCES,
    ...IN_PRODUCT,
    _tag: "moved",
    id: "change-3",
    postId: "post-launch",
    title: "Launch date",
    phase: "waiting",
    messageId: null,
  },
  {
    ...SOURCES,
    ...IN_PRODUCT,
    _tag: "recap",
    id: "call-1",
    callId: "call-1",
    title: "Weekly sync",
  },
];

describe("the fake Home brief answer", () => {
  it("writes one sentence per event and cites that event's handle", () => {
    const { sentences } = answerFrom({
      model: HOME_BRIEF_MODEL,
      prompt: homeBriefPrompt(EVENTS),
      schema: HomeBriefModelOutputSchema,
    });

    expect(sentences).toEqual([
      {
        section: "agents",
        text: "Claude Code left changes to review for Rate limits.",
        eventIds: ["e1"],
        sure: true,
      },
      { section: "decided", text: "Kai decided Pricing in Product.", eventIds: ["e2"], sure: true },
      {
        section: "agreed",
        text: "Launch date sounds Agreed in Product.",
        eventIds: ["e3"],
        sure: true,
      },
      {
        section: "moved",
        text: "Launch date moved to waiting in Product.",
        eventIds: ["e4"],
        sure: true,
      },
      {
        section: "moved",
        text: "The recap for Weekly sync is ready in Product.",
        eventIds: ["e5"],
        sure: true,
      },
    ]);
    expect(Array.flatMap(sentences, ({ eventIds }) => eventIds)).toEqual(
      Array.map(homeBriefEventHandles(EVENTS), ([handle]) => handle),
    );
  });

  it("writes a moved sentence for a story status change", () => {
    const story: Parameters<typeof homeBriefPrompt>[0][number] = {
      ...SOURCES,
      _tag: "story",
      id: "story-change-1",
      storyId: "story-billing",
      title: "Billing migration",
      circleId: null,
      circleName: null,
      at: BASE_MS,
      phase: "done",
      fromPhase: "doing",
      why: "The last invoices moved over.",
      actorName: null,
      waitingOn: [],
      whereStands: null,
      messageCount: 0,
    };
    const { sentences } = answerFrom({
      model: HOME_BRIEF_MODEL,
      prompt: homeBriefPrompt([...EVENTS, story]),
      schema: HomeBriefModelOutputSchema,
    });

    expect(sentences.at(-1)).toEqual({
      section: "moved",
      text: "The story Billing migration moved to done.",
      eventIds: ["e6"],
      sure: true,
    });
  });

  it("refuses a brief prompt with no events list", () => {
    expect(
      refusalFrom({
        model: HOME_BRIEF_MODEL,
        prompt: "Write the brief.",
        schema: HomeBriefModelOutputSchema,
      }),
    ).toEqual({
      status: 400,
      message:
        "The e2e model recognised home_brief but could not read its prompt: no readable <events> list",
    });
  });
});
