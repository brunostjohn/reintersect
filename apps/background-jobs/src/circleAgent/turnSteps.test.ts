import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { CircleAgentHandoff } from "./contextTypes";
import { circleAgentChatOffer } from "./turnSteps";

const PROMISE = {
  checkBackId: "check-back-1",
  about: "whether Theo shared the rollback plan",
  promisedAt: new Date("2026-09-28T09:00:00.000Z"),
  dueAt: new Date("2026-09-29T09:00:00.000Z"),
};

const readyThread = {
  agentReply: { replyId: "agent-reply-1", threadRootId: "root-1" },
  handoff: CircleAgentHandoff.Ready(),
  checkBack: Option.none(),
};

describe("circleAgentChatOffer", () => {
  it("offers a chat in a thread that is ready for one", () => {
    expect(circleAgentChatOffer("explicit", readyThread)).toBe("ready");
    expect(circleAgentChatOffer("implicit", readyThread)).toBe("ready");
  });

  it("never offers a chat on a check back", () => {
    expect(circleAgentChatOffer("checkBack", readyThread)).toBe("unavailable");
    expect(
      circleAgentChatOffer("explicit", { ...readyThread, checkBack: Option.some(PROMISE) }),
    ).toBe("unavailable");
  });

  it("never offers a chat outside a thread or after a move", () => {
    expect(
      circleAgentChatOffer("explicit", {
        ...readyThread,
        agentReply: { replyId: "agent-reply-1", threadRootId: null },
      }),
    ).toBe("unavailable");
    expect(
      circleAgentChatOffer("explicit", {
        ...readyThread,
        handoff: CircleAgentHandoff.Moved({ chatId: "chat-1" }),
      }),
    ).toBe("unavailable");
  });
});
