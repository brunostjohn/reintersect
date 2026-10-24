import type { AmbientConversation, AmbientJevAnswers } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { HashSet, Option } from "effect";
import { PROACTIVE_LEVEL_POLICY } from "#circleChat/proactive/levels";
import { acceptsAmbient, actFor, pickLook, strongestSignal } from "./accept.ts";
import { AmbientCheck } from "./types.ts";

const QUIET: AmbientJevAnswers = {
  ask: 0,
  revisit: 0,
  incident: 0,
  to_agent: 0,
  handled: 0,
  social: 0,
};

const answers = (overrides: Partial<AmbientJevAnswers>) => ({ ...QUIET, ...overrides });

const thresholds = (level: "low" | "medium" | "high") =>
  PROACTIVE_LEVEL_POLICY[level].jevThresholds;

const conversation = (postId: string, atMs: number): AmbientConversation => ({
  postId,
  messageIds: HashSet.make(`${postId}-message`),
  anchor: {
    id: `${postId}-message`,
    postId,
    authorMemberId: Option.some("member-1"),
    atMs,
  },
});

const answered = (postId: string, atMs: number, overrides: Partial<AmbientJevAnswers>) =>
  AmbientCheck.Answered({
    conversation: conversation(postId, atMs),
    verdict: { answers: answers(overrides), model: "jev-test", inputTokens: 100, latencyMs: 40 },
    privacy: false,
  });

describe("acceptsAmbient", () => {
  it("looks only when the strongest signal clears the level's look threshold", () => {
    const question = answers({ ask: 0.8 });

    expect(acceptsAmbient(question, thresholds("low"))).toBe(false);
    expect(acceptsAmbient(question, thresholds("medium"))).toBe(true);
    expect(acceptsAmbient(question, thresholds("high"))).toBe(true);
    expect(acceptsAmbient(answers({ ask: 0.6 }), thresholds("medium"))).toBe(false);
    expect(acceptsAmbient(answers({ ask: 0.6 }), thresholds("high"))).toBe(true);
  });

  it("counts any of ask, revisit, incident and to_agent as the signal", () => {
    expect(acceptsAmbient(answers({ revisit: 0.9 }), thresholds("low"))).toBe(true);
    expect(acceptsAmbient(answers({ incident: 0.9 }), thresholds("low"))).toBe(true);
    expect(acceptsAmbient(answers({ to_agent: 0.9 }), thresholds("low"))).toBe(true);
    expect(acceptsAmbient(answers({ handled: 0.1, social: 0.1 }), thresholds("high"))).toBe(false);
  });

  it("vetoes a look someone already handled, at the level's handled ceiling", () => {
    const answeredQuestion = answers({ ask: 0.95, handled: 0.3 });

    expect(acceptsAmbient(answeredQuestion, thresholds("low"))).toBe(false);
    expect(acceptsAmbient(answeredQuestion, thresholds("medium"))).toBe(true);
    expect(acceptsAmbient(answers({ ask: 0.95, handled: 0.45 }), thresholds("medium"))).toBe(false);
    expect(acceptsAmbient(answers({ ask: 0.95, handled: 0.45 }), thresholds("high"))).toBe(true);
  });

  it("vetoes chatter at the level's social ceiling", () => {
    expect(acceptsAmbient(answers({ ask: 0.95, social: 0.3 }), thresholds("medium"))).toBe(true);
    expect(acceptsAmbient(answers({ ask: 0.95, social: 0.4 }), thresholds("medium"))).toBe(false);
    expect(acceptsAmbient(answers({ ask: 0.95, social: 0.1 }), thresholds("high"))).toBe(true);
    expect(acceptsAmbient(answers({ ask: 0.95, social: 0.2 }), thresholds("high"))).toBe(false);
  });

  it("lets High look at a weaker signal and past a busier handled score", () => {
    expect(acceptsAmbient(answers({ ask: 0.4 }), thresholds("high"))).toBe(true);
    expect(acceptsAmbient(answers({ ask: 0.39 }), thresholds("high"))).toBe(false);
    expect(acceptsAmbient(answers({ ask: 0.95, handled: 0.7 }), thresholds("high"))).toBe(true);
    expect(acceptsAmbient(answers({ ask: 0.95, handled: 0.71 }), thresholds("high"))).toBe(false);
  });
});

describe("strongestSignal", () => {
  it("names the highest signal and breaks ties incident, revisit, ask, then to_agent", () => {
    expect(strongestSignal(answers({ ask: 0.4, to_agent: 0.7 }))).toEqual({
      signal: "to_agent",
      score: 0.7,
    });
    expect(strongestSignal(answers({ ask: 0.8, incident: 0.8 }))).toEqual({
      signal: "incident",
      score: 0.8,
    });
    expect(strongestSignal(answers({ ask: 0.8, revisit: 0.8, to_agent: 0.8 }))).toEqual({
      signal: "revisit",
      score: 0.8,
    });
    expect(strongestSignal(answers({ ask: 0.8, to_agent: 0.8 }))).toEqual({
      signal: "ask",
      score: 0.8,
    });
  });
});

describe("actFor", () => {
  it("maps ask and to_agent to ask, revisit to revisit and incident to incident", () => {
    expect(actFor("ask")).toBe("ask");
    expect(actFor("to_agent")).toBe("ask");
    expect(actFor("revisit")).toBe("revisit");
    expect(actFor("incident")).toBe("incident");
  });
});

describe("pickLook", () => {
  it("picks the single accepted conversation with the strongest signal", () => {
    const look = pickLook({
      checks: [
        answered("question", 1000, { ask: 0.8 }),
        answered("outage", 500, { incident: 0.95 }),
        answered("chatter", 2000, { ask: 0.99, social: 0.9 }),
      ],
      thresholds: thresholds("medium"),
    });

    expect(
      Option.map(look, ({ conversation: picked, signal, score, act }) => ({
        postId: picked.postId,
        signal,
        score,
        act,
      })),
    ).toEqual(Option.some({ postId: "outage", signal: "incident", score: 0.95, act: "incident" }));
  });

  it("prefers the conversation with the latest message when scores tie", () => {
    const look = pickLook({
      checks: [answered("older", 1000, { ask: 0.9 }), answered("newer", 2000, { to_agent: 0.9 })],
      thresholds: thresholds("high"),
    });

    expect(Option.map(look, ({ conversation: picked, act }) => [picked.postId, act])).toEqual(
      Option.some(["newer", "ask"]),
    );
  });

  it("skips failed checks and returns none when nothing clears the bar", () => {
    const failed = AmbientCheck.Failed({
      conversation: conversation("failed", 3000),
      outcome: "unavailable",
      reason: "TypeSafeUnavailableError",
      privacy: false,
    });

    expect(
      pickLook({
        checks: [failed, answered("quiet", 1000, { ask: 0.5 })],
        thresholds: thresholds("low"),
      }),
    ).toEqual(Option.none());
  });
});
