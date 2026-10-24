import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { Audience } from "#ai/tools/audience";
import { agentConversationAccessWhere } from "#ai/tools/conversationAccess";
import { audienceAgentConversationWhere } from "./access.ts";

const VIEWER = { memberId: "member-ada", orgId: "org-1", userId: "user-ada" };

const CIRCLE = Audience.Circle({
  circleId: "circle-1",
  allowedCircleIds: ["circle-1", "circle-2"],
  sourcePostId: "post-1",
  sourceReplyId: Option.none(),
});

describe("audienceAgentConversationWhere", () => {
  it("shows a circle audience only the runs and chats shared with its circles", () => {
    expect(
      audienceAgentConversationWhere({ audience: CIRCLE, viewer: Option.some(VIEWER) }),
    ).toStrictEqual(
      Option.some({
        deletedAt: null,
        parentId: null,
        organizationId: "org-1",
        sharedWithCircles: { some: { team: { id: { in: ["circle-1", "circle-2"] } } } },
      }),
    );
  });

  it("never reaches a chat only because it was opened from a conversation in the circle", () => {
    const where = audienceAgentConversationWhere({
      audience: CIRCLE,
      viewer: Option.some(VIEWER),
    });

    expect(JSON.stringify(Option.getOrNull(where))).not.toContain("initiatedFromPost");
  });

  it("keeps the caller's own access for a caller audience", () => {
    expect(
      audienceAgentConversationWhere({
        audience: Audience.Caller(),
        viewer: Option.some(VIEWER),
      }),
    ).toStrictEqual(Option.some(agentConversationAccessWhere(VIEWER)));
  });

  it("reads no runs or chats without a viewer", () => {
    expect(
      audienceAgentConversationWhere({ audience: CIRCLE, viewer: Option.none() }),
    ).toStrictEqual(Option.none());
  });
});
