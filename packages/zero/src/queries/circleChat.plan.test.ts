import { describe, expect, it } from "vitest";
import { type QueryJoin, queryJoins, queryRelations } from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";

const ctx = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const TEAM_ID = "team-1";

const POST_ID = "post-1";

const PAGE = { dir: "backward", limit: 50, start: null } as const;

const joinAt = (joins: ReadonlyArray<QueryJoin>, path: string) =>
  joins.find((join) => join.path === path);

describe("circle chat query plans", () => {
  it("resolves a single card's post gate as a scalar pinned by the post id", () => {
    const args = { teamId: TEAM_ID, postId: POST_ID };
    const card = queryJoins(circleChatQueries.card.fn({ args, ctx }));
    const conversation = queryJoins(circleChatQueries.conversation.fn({ args, ctx }));

    for (const joins of [card, conversation]) {
      expect(joinAt(joins, "conversationCard>post")).toMatchObject({ scalar: true, pins: ["id"] });
      expect(joinAt(joins, "conversationCard>team")).toMatchObject({ scalar: true, pins: ["id"] });
    }
  });

  it("keeps the list's post gate a planned join, since a page has no single post id", () => {
    const joins = queryJoins(
      circleChatQueries.conversations.fn({ args: { teamId: TEAM_ID, tab: "all", ...PAGE }, ctx }),
    );

    expect(joinAt(joins, "conversationCard>post")).toMatchObject({
      scalar: undefined,
      flip: undefined,
    });
  });

  it("drives the agent-working tab's post join, not the merged-post gate, from running execute runs", () => {
    const joins = queryJoins(
      circleChatQueries.conversations.fn({
        args: { teamId: TEAM_ID, tab: "agentWorking", ...PAGE },
        ctx,
      }),
    );

    expect(
      joins.filter(({ path }) => path === "conversationCard>post").map(({ flip }) => flip),
    ).toEqual([undefined, true]);
  });

  it("drives the needs-me tab from the caller's waiting rows", () => {
    const joins = queryJoins(
      circleChatQueries.conversations.fn({
        args: { teamId: TEAM_ID, tab: "needsMe", ...PAGE },
        ctx,
      }),
    );

    expect(joinAt(joins, "conversationCard>members")).toMatchObject({ flip: true });
  });

  it("checks agent conversation grants from the conversation side wherever a row links one", () => {
    const stream = queryJoins(
      circleChatQueries.stream.fn({ args: { teamId: TEAM_ID, ...PAGE }, ctx }),
    );
    const pane = queryJoins(
      circleChatQueries.paneEvents.fn({ args: { teamId: TEAM_ID, postId: POST_ID, ...PAGE }, ctx }),
    );
    const card = queryJoins(
      circleChatQueries.card.fn({ args: { teamId: TEAM_ID, postId: POST_ID }, ctx }),
    );
    const grantArms = [
      [stream, "circleStreamEntry.message.continuedInConversations"],
      [pane, "teamMessageBoardPostEvent.agentConversation"],
      [card, "conversationCard.post.memberAgentConversations"],
    ] as const;

    for (const [joins, path] of grantArms) {
      expect(joinAt(joins, `${path}>sharedWithMembers`)).toMatchObject({ flip: false });
      expect(joinAt(joins, `${path}>sharedWithCircles`)).toMatchObject({ flip: false });
      expect(joinAt(joins, `${path}>sharedWithCircles>team`)).toMatchObject({ flip: false });
      expect(joinAt(joins, `${path}>sharedWithCircles>team>teamMembers`)).toMatchObject({
        flip: false,
      });
    }
  });

  it("loads only the reply relations the pane renders", () => {
    const relations = queryRelations(
      circleChatQueries.paneEvents.fn({ args: { teamId: TEAM_ID, postId: POST_ID, ...PAGE }, ctx }),
    );

    expect(relations).toContain("teamMessageBoardPostEvent.reply.streamEntry");
    expect(relations).not.toContain("teamMessageBoardPostEvent.reply.subscribers");
    expect(relations).not.toContain("teamMessageBoardPostEvent.reply.connectReplica");
  });

  it("leaves the decision off stream anchors, which never render it", () => {
    const relations = queryRelations(
      circleChatQueries.stream.fn({ args: { teamId: TEAM_ID, ...PAGE }, ctx }),
    );

    expect(relations).toContain("circleStreamEntry.post.card");
    expect(relations).not.toContain("circleStreamEntry.post.currentDecision");
  });
});
