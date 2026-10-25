import { asQueryInternals } from "@reintersect/database/zero/internals";
import { Array, Order } from "effect";
import { describe, expect, it } from "vitest";
import { type QueryJoin, queryJoins, queryRelations } from "#__test__/index";
import { circleChatQueries, RECENT_CARDS_LIMIT } from "#queries/circleChat";

const ctx = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const TEAM_ID = "team-1";

const POST_ID = "post-1";

const PAGE = { dir: "backward", limit: 50, start: null } as const;

const joinAt = (joins: ReadonlyArray<QueryJoin>, path: string) =>
  joins.find((join) => join.path === path);

describe("circle chat query plans", () => {
  it("keeps a single card's post gate a planned join, since every message rewrites the post row", () => {
    const args = { teamId: TEAM_ID, postId: POST_ID };
    const card = queryJoins(circleChatQueries.card.fn({ args, ctx }));
    const conversation = queryJoins(circleChatQueries.conversation.fn({ args, ctx }));

    for (const joins of [card, conversation]) {
      expect(joinAt(joins, "conversationCard>post")).toMatchObject({
        scalar: undefined,
        pins: ["id"],
      });
      expect(joinAt(joins, "conversationCard>team")).toMatchObject({ scalar: true, pins: ["id"] });
    }
  });

  it("keeps the pane's root post gate a planned join over a scalar circle check", () => {
    const pane = queryJoins(
      circleChatQueries.paneEvents.fn({ args: { teamId: TEAM_ID, postId: POST_ID, ...PAGE }, ctx }),
    );

    expect(joinAt(pane, "teamMessageBoardPostEvent>rootPost")).toMatchObject({
      scalar: undefined,
      pins: ["id"],
    });
    expect(joinAt(pane, "teamMessageBoardPostEvent>rootPost>team")).toMatchObject({
      scalar: true,
      pins: ["id"],
    });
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

  it("filters the agent-working tab on turn state from the pinned run, with the legacy columns beside it", () => {
    const joins = queryJoins(
      circleChatQueries.conversations.fn({
        args: { teamId: TEAM_ID, tab: "agentWorking", ...PAGE },
        ctx,
      }),
    );

    expect(joinAt(joins, "conversationCard>post>memberAgentConversations>state")).toMatchObject({
      flip: false,
      scalar: undefined,
    });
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

  it("relates turn state and reply counts only through single-row hops", () => {
    const stream = queryRelations(
      circleChatQueries.stream.fn({ args: { teamId: TEAM_ID, ...PAGE }, ctx }),
    );
    const pane = queryRelations(
      circleChatQueries.paneEvents.fn({ args: { teamId: TEAM_ID, postId: POST_ID, ...PAGE }, ctx }),
    );
    const card = queryRelations(
      circleChatQueries.card.fn({ args: { teamId: TEAM_ID, postId: POST_ID }, ctx }),
    );
    const list = queryRelations(
      circleChatQueries.conversations.fn({ args: { teamId: TEAM_ID, tab: "all", ...PAGE }, ctx }),
    );

    expect(stream).toContain("circleStreamEntry.post.counts");
    expect(stream).toContain("circleStreamEntry.message.continuedInConversations.state");
    expect(stream).not.toContain("circleStreamEntry.message.post.counts");
    expect(pane).toContain("teamMessageBoardPostEvent.agentConversation.state");
    expect(card).toContain("conversationCard.post.counts");
    expect(card).toContain("conversationCard.post.memberAgentConversations.state");
    expect(list).toContain("conversationCard.post.counts");
  });

  it("gives the stream card the relations the message chip used to carry, behind the circle gate", () => {
    const query = circleChatQueries.streamCard.fn({
      args: { teamId: TEAM_ID, postId: POST_ID },
      ctx,
    });

    expect(Array.sort(queryRelations(query), Order.string)).toStrictEqual([
      "conversationCard.circleStatus",
      "conversationCard.externalWaits",
      "conversationCard.externalWaits.person",
      "conversationCard.members",
      "conversationCard.members.member",
      "conversationCard.members.member.user",
      "conversationCard.statusChanges",
      "conversationCard.statusChanges.whyMessage",
      "conversationCard.statusChanges.whyMessage.author",
      "conversationCard.statusChanges.whyMessage.author.appInstall",
      "conversationCard.statusChanges.whyMessage.author.appInstall.app",
      "conversationCard.statusChanges.whyMessage.author.appStream",
      "conversationCard.statusChanges.whyMessage.author.member",
      "conversationCard.statusChanges.whyMessage.author.member.user",
      "conversationCard.statusChanges.whyMessage.author.sourcePeer",
    ]);
    expect(joinAt(queryJoins(query), "conversationCard>team")).toMatchObject({
      scalar: true,
      pins: ["id"],
    });
  });

  it("gives a related card its circle and status, gated on any circle the caller can see", () => {
    const query = circleChatQueries.relatedCard.fn({ args: { postId: POST_ID }, ctx });

    expect(Array.sort(queryRelations(query), Order.string)).toStrictEqual([
      "conversationCard.circleStatus",
      "conversationCard.team",
    ]);
    expect(joinAt(queryJoins(query), "conversationCard>team")).toMatchObject({
      scalar: undefined,
    });
  });

  it("preloads recent cards with exactly the stream card's subtree, newest first", () => {
    const recent = circleChatQueries.recentCards.fn({ args: { teamId: TEAM_ID }, ctx });
    const single = circleChatQueries.streamCard.fn({
      args: { teamId: TEAM_ID, postId: POST_ID },
      ctx,
    });
    const { ast } = asQueryInternals(recent);

    expect(queryRelations(recent)).toStrictEqual(queryRelations(single));
    expect(queryRelations(recent)).not.toContain("conversationCard.post");
    expect(ast.orderBy).toStrictEqual([
      ["lastMessageAt", "desc"],
      ["id", "desc"],
    ]);
    expect(ast.limit).toBe(RECENT_CARDS_LIMIT);
    expect(joinAt(queryJoins(recent), "conversationCard>team")).toMatchObject({
      scalar: true,
      pins: ["id"],
    });
  });

  it("relates the caller's read state and the circle head on the membership", () => {
    const relations = queryRelations(
      circleChatQueries.membership.fn({ args: { teamId: TEAM_ID }, ctx }),
    );

    expect(relations).toContain("teamMember.readState");
    expect(relations).toContain("teamMember.team.head");
  });

  it("leaves the decision off stream anchors, which never render it", () => {
    const relations = queryRelations(
      circleChatQueries.stream.fn({ args: { teamId: TEAM_ID, ...PAGE }, ctx }),
    );

    expect(relations).toContain("circleStreamEntry.post.card");
    expect(relations).not.toContain("circleStreamEntry.post.currentDecision");
  });
});
