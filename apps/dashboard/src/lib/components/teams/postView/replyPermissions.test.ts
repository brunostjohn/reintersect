import type { ConversationEventReply } from "./types";
import { describe, expect, it } from "vitest";
import { replyPermissions } from "./replyPermissions";

const AUTHOR = "member-author";
const TRIGGER = "member-trigger";
const OTHER = "member-other";
const ADMIN = "member-admin";
const APP_ACTOR = "actor-app";
const AGENT_ACTOR = "reintersect";

type Reply = Pick<ConversationEventReply, "authorId" | "author" | "triggeredByMemberId">;

const memberReply = {
  authorId: AUTHOR,
  author: { id: AUTHOR, kind: "member" },
  triggeredByMemberId: null,
} as unknown as Reply;

const appReply = {
  authorId: APP_ACTOR,
  author: { id: APP_ACTOR, kind: "app" },
  triggeredByMemberId: null,
} as unknown as Reply;

const agentReply = {
  authorId: AGENT_ACTOR,
  author: { id: AGENT_ACTOR, kind: "agent" },
  triggeredByMemberId: TRIGGER,
} as unknown as Reply;

const untriggeredAgentReply = { ...agentReply, triggeredByMemberId: null } as unknown as Reply;

const permissionsFor = (reply: Reply, memberId: string) =>
  replyPermissions({ reply, memberId, isCircleAdmin: memberId === ADMIN });

describe("replyPermissions", () => {
  it.each([
    ["the author", AUTHOR, { canEdit: true, canDelete: true }],
    ["the triggering member", TRIGGER, { canEdit: false, canDelete: false }],
    ["another member", OTHER, { canEdit: false, canDelete: false }],
    ["a circle admin", ADMIN, { canEdit: false, canDelete: true }],
  ])("gives %s these rights on a member's reply", (_viewer, memberId, expected) => {
    expect(permissionsFor(memberReply, memberId)).toEqual(expected);
  });

  it.each([
    ["the app actor", APP_ACTOR, { canEdit: true, canDelete: true }],
    ["the triggering member", TRIGGER, { canEdit: false, canDelete: false }],
    ["another member", OTHER, { canEdit: false, canDelete: false }],
    ["a circle admin", ADMIN, { canEdit: false, canDelete: true }],
  ])("keeps today's rights for %s on an app's reply", (_viewer, memberId, expected) => {
    expect(permissionsFor(appReply, memberId)).toEqual(expected);
  });

  it.each([
    ["the agent actor", AGENT_ACTOR, { canEdit: false, canDelete: false }],
    ["the triggering member", TRIGGER, { canEdit: false, canDelete: true }],
    ["another member", OTHER, { canEdit: false, canDelete: false }],
    ["a circle admin", ADMIN, { canEdit: false, canDelete: true }],
  ])("gives %s these rights on an agent reply", (_viewer, memberId, expected) => {
    expect(permissionsFor(agentReply, memberId)).toEqual(expected);
  });

  it.each([
    ["the triggering member", TRIGGER, { canEdit: false, canDelete: false }],
    ["another member", OTHER, { canEdit: false, canDelete: false }],
    ["a circle admin", ADMIN, { canEdit: false, canDelete: true }],
  ])("gives %s these rights on an agent reply nobody triggered", (_viewer, memberId, expected) => {
    expect(permissionsFor(untriggeredAgentReply, memberId)).toEqual(expected);
  });

  it("gives a viewer without a member id no rights", () => {
    expect(replyPermissions({ reply: memberReply, memberId: null, isCircleAdmin: false })).toEqual({
      canEdit: false,
      canDelete: false,
    });
  });
});
