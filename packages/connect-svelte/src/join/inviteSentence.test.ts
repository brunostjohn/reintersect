import type { JoinInvite } from "./types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import {
  INVITER_SLOT,
  inviteSentenceParts,
  joinCircleLabel,
  joinHeadline,
  splitLeadWord,
  WORKSPACE_SLOT,
} from "./inviteSentence";

const INVITE: JoinInvite = {
  connectionId: "connection-1",
  hostOrganizationId: "org-1",
  hostWorkspaceName: "Reintersect",
  hostWorkspaceLogoUrl: null,
  circleName: "Launch partners",
  circleEmoji: "🚀",
  invitedBy: { id: "member-1", name: "Bruno St John", avatarUrl: null },
  paths: ["slack", "reintersect"],
};

describe("inviteSentenceParts", () => {
  it("splits a sentence around the inviter and workspace slots in reading order", () => {
    expect(
      inviteSentenceParts(`${INVITER_SLOT} from ${WORKSPACE_SLOT} invited you to Launch.`),
    ).toStrictEqual([
      { kind: "inviter" },
      { kind: "text", text: " from " },
      { kind: "workspace" },
      { kind: "text", text: " invited you to Launch." },
    ]);
  });

  it("keeps a sentence without slots as one text part", () => {
    expect(inviteSentenceParts("Check the whole link.")).toStrictEqual([
      { kind: "text", text: "Check the whole link." },
    ]);
  });

  it("keeps adjacent slots apart and drops empty text between them", () => {
    expect(inviteSentenceParts(`Ask ${WORKSPACE_SLOT}${INVITER_SLOT}`)).toStrictEqual([
      { kind: "text", text: "Ask " },
      { kind: "workspace" },
      { kind: "inviter" },
    ]);
  });
});

describe("splitLeadWord", () => {
  it.each([
    ["Bruno St John", { lead: "Bruno", rest: " St John" }],
    ["Reintersect", { lead: "Reintersect", rest: "" }],
    ["Northwind Traders International", { lead: "Northwind", rest: " Traders International" }],
    ["", { lead: "", rest: "" }],
  ])("splits %j", (name, expected) => {
    expect(splitLeadWord(name)).toStrictEqual(expected);
  });
});

describe("joinHeadline", () => {
  it("places the inviter and the workspace as slots and names the circle in the text", () => {
    const parts = inviteSentenceParts(joinHeadline(INVITE));

    expect(parts.filter((part) => part.kind !== "text")).toStrictEqual([
      { kind: "inviter" },
      { kind: "workspace" },
    ]);
    expect(joinHeadline(INVITE)).toBe(
      m.connect_join_headline({
        inviter: INVITER_SLOT,
        workspace: WORKSPACE_SLOT,
        circle: "🚀 Launch partners",
      }),
    );
  });

  it("leaves the inviter slot out when nobody is named", () => {
    const parts = inviteSentenceParts(joinHeadline({ ...INVITE, invitedBy: null }));

    expect(parts.filter((part) => part.kind !== "text")).toStrictEqual([{ kind: "workspace" }]);
  });
});

describe("joinCircleLabel", () => {
  it("puts the circle's emoji before its name, like the circle appears everywhere else", () => {
    expect(joinCircleLabel(INVITE)).toBe("🚀 Launch partners");
  });

  it.each([null, "", "  "])("names the circle alone when its emoji is %j", (circleEmoji) => {
    expect(joinCircleLabel({ circleName: "Launch partners", circleEmoji })).toBe("Launch partners");
  });
});
