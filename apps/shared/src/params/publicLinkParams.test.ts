import { describe, expect, it } from "vitest";
import { match as matchKind } from "./publicLinkKind";
import { match as matchToken } from "./publicLinkToken";

const TOKEN = "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

describe("public link parameters", () => {
  it("serves posts, decisions, chats and passports under their URL segments only", () => {
    expect(
      ["post", "decision", "chat", "passport", "agentChat", "Post", "call", "embed", ""].map(
        (param) => matchKind(param),
      ),
    ).toEqual([true, true, true, true, false, false, false, false, false]);
  });

  it("serves a story under its URL segment only", () => {
    expect(["story", "stories", "Story"].map((param) => matchKind(param))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("serves a chat message and a chat conversation under their URL segments only", () => {
    expect(
      ["message", "conversation", "chatMessage", "chatConversation", "outcome", "messages"].map(
        (param) => matchKind(param),
      ),
    ).toEqual([true, true, false, false, false, false]);
  });

  it("takes exactly 43 base64url characters as a token", () => {
    expect(
      [
        TOKEN,
        TOKEN.slice(1),
        `${TOKEN}a`,
        `${TOKEN.slice(1)}=`,
        `${TOKEN.slice(1)}.`,
        `${TOKEN.slice(1)}/`,
        "og.png",
        "",
      ].map((param) => matchToken(param)),
    ).toEqual([true, false, false, false, false, false, false, false]);
  });
});
