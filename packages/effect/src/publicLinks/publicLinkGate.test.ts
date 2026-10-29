import { describe, expect, it } from "vitest";
import { canSharePublicly } from "./publicLinkGate";

const OWN_CIRCLE = { external: false, connected: false };

const postTarget = { kind: "post", circle: OWN_CIRCLE, unsupported: false } as const;

describe("canSharePublicly", () => {
  it("allows a post, a decision and the owner's chat in an ordinary circle", () => {
    expect(canSharePublicly({ flagOn: true, workspaceEnabled: true, target: postTarget })).toBe(
      true,
    );
    expect(
      canSharePublicly({
        flagOn: true,
        workspaceEnabled: true,
        target: { kind: "decision", circle: OWN_CIRCLE, unsupported: false },
      }),
    ).toBe(true);
    expect(
      canSharePublicly({
        flagOn: true,
        workspaceEnabled: true,
        target: { kind: "agentChat", ownerMemberId: "member-1", viewerMemberId: "member-1" },
      }),
    ).toBe(true);
  });

  it("refuses everything while the flag is off", () => {
    expect(canSharePublicly({ flagOn: false, workspaceEnabled: true, target: postTarget })).toBe(
      false,
    );
  });

  it("refuses everything while the workspace has public links turned off", () => {
    expect(canSharePublicly({ flagOn: true, workspaceEnabled: false, target: postTarget })).toBe(
      false,
    );
  });

  it("refuses posts and decisions in external or connected circles", () => {
    for (const circle of [
      { external: true, connected: false },
      { external: false, connected: true },
    ]) {
      expect(
        canSharePublicly({
          flagOn: true,
          workspaceEnabled: true,
          target: { ...postTarget, circle },
        }),
      ).toBe(false);
      expect(
        canSharePublicly({
          flagOn: true,
          workspaceEnabled: true,
          target: { kind: "decision", circle, unsupported: false },
        }),
      ).toBe(false);
    }
  });

  it("refuses posts and decisions the server will not snapshot, like app or agent conversations", () => {
    for (const kind of ["post", "decision"] as const) {
      expect(
        canSharePublicly({
          flagOn: true,
          workspaceEnabled: true,
          target: { kind, circle: OWN_CIRCLE, unsupported: true },
        }),
      ).toBe(false);
    }
  });

  it("lets only the bearer share their passport", () => {
    expect(
      canSharePublicly({
        flagOn: true,
        workspaceEnabled: true,
        target: { kind: "passport", ownerMemberId: "member-1", viewerMemberId: "member-1" },
      }),
    ).toBe(true);
    expect(
      canSharePublicly({
        flagOn: true,
        workspaceEnabled: true,
        target: { kind: "passport", ownerMemberId: "member-1", viewerMemberId: "member-2" },
      }),
    ).toBe(false);
    expect(
      canSharePublicly({
        flagOn: true,
        workspaceEnabled: false,
        target: { kind: "passport", ownerMemberId: "member-1", viewerMemberId: "member-1" },
      }),
    ).toBe(false);
  });

  it("allows a chat message and a chat conversation only where the circle is a chat circle", () => {
    for (const kind of ["chatMessage", "chatConversation"] as const) {
      const target = { kind, circle: OWN_CIRCLE, unsupported: false, chatSurface: true };

      expect(canSharePublicly({ flagOn: true, workspaceEnabled: true, target })).toBe(true);
      expect(
        canSharePublicly({
          flagOn: true,
          workspaceEnabled: true,
          target: { ...target, chatSurface: false },
        }),
      ).toBe(false);
      expect(
        canSharePublicly({
          flagOn: true,
          workspaceEnabled: true,
          target: { ...target, unsupported: true },
        }),
      ).toBe(false);
      expect(
        canSharePublicly({
          flagOn: true,
          workspaceEnabled: true,
          target: { ...target, circle: { external: false, connected: true } },
        }),
      ).toBe(false);
      expect(canSharePublicly({ flagOn: false, workspaceEnabled: true, target })).toBe(false);
      expect(canSharePublicly({ flagOn: true, workspaceEnabled: false, target })).toBe(false);
    }
  });

  it("refuses a chat for anyone but its owner", () => {
    expect(
      canSharePublicly({
        flagOn: true,
        workspaceEnabled: true,
        target: { kind: "agentChat", ownerMemberId: "member-1", viewerMemberId: "member-2" },
      }),
    ).toBe(false);
  });

  describe("stories", () => {
    const story = {
      kind: "story",
      audience: "workspace",
      circle: null,
      ownerMemberId: null,
      viewerMemberId: "member-1",
      closed: false,
    } as const;

    const allowed = (target: Parameters<typeof canSharePublicly>[0]["target"]) =>
      canSharePublicly({ flagOn: true, workspaceEnabled: true, target });

    it("lets any reader share a workspace story or a story in their own circle", () => {
      expect(allowed(story)).toBe(true);
      expect(allowed({ ...story, audience: "circle", circle: OWN_CIRCLE })).toBe(true);
    });

    it("never shares a story between two people", () => {
      expect(allowed({ ...story, audience: "pair" })).toBe(false);
    });

    it("lets only the chat's owner share a story about one agent chat", () => {
      const chatStory = { ...story, audience: "agentChat", ownerMemberId: "member-1" } as const;

      expect(allowed(chatStory)).toBe(true);
      expect(allowed({ ...chatStory, viewerMemberId: "member-2" })).toBe(false);
    });

    it("refuses merged or dismissed stories and stories in external or connected circles", () => {
      expect(allowed({ ...story, closed: true })).toBe(false);
      expect(
        allowed({ ...story, audience: "circle", circle: { external: true, connected: false } }),
      ).toBe(false);
      expect(
        allowed({ ...story, audience: "circle", circle: { external: false, connected: true } }),
      ).toBe(false);
    });

    it("follows the flag and the workspace switch", () => {
      expect(canSharePublicly({ flagOn: false, workspaceEnabled: true, target: story })).toBe(
        false,
      );
      expect(canSharePublicly({ flagOn: true, workspaceEnabled: false, target: story })).toBe(
        false,
      );
    });
  });
});
