import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  connectCallOgPath,
  connectCircleLabel,
  connectCircleOgPath,
  connectConversationOgPath,
  connectGateLine,
  connectGateTitle,
  connectInviteOgAlt,
  connectInviteOgPath,
  connectInviteOgState,
  connectMessageParam,
  connectReplyParam,
  connectStateOgAlt,
} from "./connectOg";

const VIEW = {
  connectionId: "cmconnect7k2m9x",
  key: "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE",
};

describe("connect sharing image paths", () => {
  it("sits the image next to the page it describes", () => {
    expect(connectCircleOgPath(VIEW)).toBe(`/connect/${VIEW.connectionId}/${VIEW.key}/og.png`);
    expect(connectConversationOgPath({ ...VIEW, postId: "post_1", replyId: Option.none() })).toBe(
      `/connect/${VIEW.connectionId}/${VIEW.key}/c/post_1/og.png`,
    );
    expect(connectInviteOgPath("invite_token-1")).toBe("/connect/join/invite_token-1/og.png");
    expect(connectCallOgPath({ ...VIEW, postId: "post_1", callId: "call_7" })).toBe(
      `/connect/${VIEW.connectionId}/${VIEW.key}/c/post_1/call/call_7/og.png`,
    );
  });

  it("carries a reply permalink into the image as ?reply=", () => {
    expect(
      connectConversationOgPath({ ...VIEW, postId: "post_1", replyId: Option.some("reply_9") }),
    ).toBe(`/connect/${VIEW.connectionId}/${VIEW.key}/c/post_1/og.png?reply=reply_9`);
  });

  it("reads only a well formed message id from the query", () => {
    expect(connectMessageParam(new URLSearchParams("message=message_9"))).toEqual(
      Option.some("message_9"),
    );
    expect(connectMessageParam(new URLSearchParams("message=a%20b"))).toEqual(Option.none());
    expect(connectMessageParam(new URLSearchParams("message="))).toEqual(Option.none());
    expect(connectMessageParam(new URLSearchParams("reply=message_9"))).toEqual(Option.none());
  });

  it("reads only a well formed reply id from the query", () => {
    expect(connectReplyParam(new URLSearchParams("reply=reply_9"))).toEqual(Option.some("reply_9"));
    expect(connectReplyParam(new URLSearchParams("reply=a%20b"))).toEqual(Option.none());
    expect(connectReplyParam(new URLSearchParams("reply="))).toEqual(Option.none());
    expect(connectReplyParam(new URLSearchParams("other=reply_9"))).toEqual(Option.none());
  });
});

describe("connect sharing image alt text", () => {
  const circle = { circleName: "Rocicorp", circleEmoji: "🤝", hostWorkspaceName: "Acme" };

  it("names the circle with its emoji", () => {
    expect(connectCircleLabel(circle)).toBe("🤝 Rocicorp");
    expect(connectCircleLabel({ circleName: " Rocicorp ", circleEmoji: null })).toBe("Rocicorp");
  });

  it("describes an invite without any link secret", () => {
    const alt = connectInviteOgAlt(circle);

    expect(alt).toBe("Invitation from Acme to connect with 🤝 Rocicorp");
    expect(alt).not.toContain(VIEW.key);
  });

  it("names only the host and the sign-in for a read-only link", () => {
    expect(connectGateTitle("Acme")).toBe("Shared by Acme on Reintersect");
    expect(connectGateLine("slack")).toBe("Sign in with Slack to view");
    expect(connectGateLine("discord")).toBe("Sign in with Discord to view");
  });

  it("uses the state card's title for a link that no longer opens", () => {
    expect(connectStateOgAlt("linkInvalid")).toBe("This link doesn't work");
    expect(connectStateOgAlt("conversationMissing")).toBe("This conversation isn't shared here");
  });
});

describe("connectInviteOgState", () => {
  it("maps every closed or invalid invite reason to its card", () => {
    expect(
      (["expired", "consumed", "revoked", "unknown"] as const).map(connectInviteOgState),
    ).toEqual(["inviteExpired", "inviteConsumed", "inviteRevoked", "inviteUnknown"]);
  });
});
