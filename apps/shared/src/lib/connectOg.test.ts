import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  connectCallOgPath,
  connectCircleLabel,
  connectCircleOgAlt,
  connectCircleOgPath,
  connectConversationOgAlt,
  connectConversationOgPath,
  connectInviteOgAlt,
  connectInviteOgPath,
  connectInviteOgState,
  connectReplyOgAlt,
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

  it("reads only a well formed reply id from the query", () => {
    expect(connectReplyParam(new URLSearchParams("reply=reply_9"))).toEqual(Option.some("reply_9"));
    expect(connectReplyParam(new URLSearchParams("reply=a%20b"))).toEqual(Option.none());
    expect(connectReplyParam(new URLSearchParams("reply="))).toEqual(Option.none());
    expect(connectReplyParam(new URLSearchParams("other=reply_9"))).toEqual(Option.none());
  });
});

describe("connect sharing image alt text", () => {
  const circle = { circleName: "Rocicorp", circleEmoji: "🤝", hostWorkspaceName: "Acme" };

  it("names the circle with its emoji and who shared it", () => {
    expect(connectCircleLabel(circle)).toBe("🤝 Rocicorp");
    expect(connectCircleLabel({ circleName: " Rocicorp ", circleEmoji: null })).toBe("Rocicorp");
    expect(connectCircleOgAlt(circle)).toBe("🤝 Rocicorp, shared by Acme on Reintersect");
  });

  it("describes a conversation, a reply and an invite without any link secret", () => {
    const alts = [
      connectConversationOgAlt({ title: "Importer rollout", circle }),
      connectReplyOgAlt({ authorName: "Aaron Boodman", title: "Importer rollout" }),
      connectInviteOgAlt({ circleName: "Rocicorp", circleEmoji: "🤝", hostWorkspaceName: "Acme" }),
    ];

    expect(alts).toEqual([
      "Importer rollout, a conversation in 🤝 Rocicorp",
      "Aaron Boodman replied in Importer rollout",
      "Invitation from Acme to connect with 🤝 Rocicorp",
    ]);
    expect(alts.join(" ")).not.toContain(VIEW.key);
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
