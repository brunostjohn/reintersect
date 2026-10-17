/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { m } from "@reintersect/copy/messages";
import {
  AGENT_NOT_TYPING,
  agentReplied,
  isAgentTyping,
  memberTypers,
  peopleFirst,
  typingText,
  visibleTypers,
} from "./typingAgent";

jest.mock("@reintersect/effect/schema", () => ({ CIRCLE_AGENT_ACTOR_ID: "reintersect" }));

describe("typing agent", () => {
  it("spots the agent among the typers", () => {
    expect(isAgentTyping(["member-kai", "reintersect"])).toBe(true);
    expect(isAgentTyping(["member-kai"])).toBe(false);
  });

  it("counts the agent as replied once a newer agent message lands", () => {
    const mark = { typing: true, messageId: "message-1" };

    expect(agentReplied({ mark, latestAgentMessageId: "message-1" })).toBe(false);
    expect(agentReplied({ mark, latestAgentMessageId: "message-2" })).toBe(true);
    expect(agentReplied({ mark: AGENT_NOT_TYPING, latestAgentMessageId: "message-2" })).toBe(false);
  });

  it("hides only the agent after it replied", () => {
    const typers = ["member-kai", "reintersect"];

    expect(visibleTypers({ typers, replied: true })).toStrictEqual(["member-kai"]);
    expect(visibleTypers({ typers, replied: false })).toStrictEqual(typers);
  });

  it("lists people before the agent and looks up only people", () => {
    expect(peopleFirst(["reintersect", "member-kai"])).toStrictEqual(["member-kai", "reintersect"]);
    expect(memberTypers(["reintersect", "member-kai"])).toStrictEqual(["member-kai"]);
  });

  it("names the agent as Reintersect and a person by first name", () => {
    expect(typingText({ typers: ["reintersect"], firstName: undefined })).toBe(
      m.mobile_typing_one({ name: m.common_labels_reintersect() }),
    );
    expect(typingText({ typers: ["member-kai"], firstName: "Kai" })).toBe(
      m.mobile_typing_one({ name: "Kai" }),
    );
    expect(typingText({ typers: ["member-kai"], firstName: null })).toBe(
      m.mobile_typing_one({ name: m.mobile_typing_someone() }),
    );
    expect(typingText({ typers: ["member-kai", "reintersect"], firstName: "Kai" })).toBe(
      m.mobile_typing_multiple({ count: 2 }),
    );
  });
});
