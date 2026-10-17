import type { Query, ZeroSchema } from "@reintersect/database/zero";
import { describe, expect, it } from "vitest";
import { queryJoins, queryRelations } from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";
import { eventQueries } from "#queries/events";
import { hostedBlockQueries } from "#queries/hostedBlocks";
import { personQueries } from "#queries/people";

const ctx = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const TEAM_ID = "team-1";

const POST_ID = "post-1";

const PAGE = { dir: "backward", limit: 50, start: null } as const;

const BLOCK_PARTS = ["", ".install", ".app", ".audienceSlots", ".viewerValues", ".tallies"];

const blockRelations = (host: string) =>
  BLOCK_PARTS.map((part) => `${host}.integrationBlocks${part}`);

const planOf = <
  TTable extends keyof TSchema["tables"] & string,
  TSchema extends ZeroSchema,
  TReturn,
>(
  query: Query<TTable, TSchema, TReturn>,
) => ({ relations: queryRelations(query), joins: queryJoins(query) });

const surfaces = [
  [
    "the circle chat stream",
    planOf(circleChatQueries.stream.fn({ args: { teamId: TEAM_ID, ...PAGE }, ctx })),
    "circleStreamEntry.message",
  ],
  [
    "a circle chat stream entry",
    planOf(circleChatQueries.streamEntry.fn({ args: { teamId: TEAM_ID, key: "entry-1" }, ctx })),
    "circleStreamEntry.message",
  ],
  [
    "the conversation pane",
    planOf(
      circleChatQueries.paneEvents.fn({ args: { teamId: TEAM_ID, postId: POST_ID, ...PAGE }, ctx }),
    ),
    "teamMessageBoardPostEvent.reply",
  ],
  [
    "a conversation pane row",
    planOf(
      circleChatQueries.paneEvent.fn({
        args: { teamId: TEAM_ID, postId: POST_ID, rowKey: "reply-1" },
        ctx,
      }),
    ),
    "teamMessageBoardPostEvent.reply",
  ],
  [
    "a DM page",
    planOf(personQueries.messagesPaginated.fn({ args: { personId: "member-2", ...PAGE }, ctx })),
    "memberChatMessage",
  ],
  [
    "a DM permalink",
    planOf(
      personQueries.oneSingularMessage.fn({ args: { id: "message-1", personId: "member-2" }, ctx }),
    ),
    "memberChatMessage",
  ],
  [
    "the thread page",
    planOf(
      eventQueries.conversationEvents.fn({
        args: { postId: POST_ID, teamId: TEAM_ID, dir: "forward", limit: 50, start: null },
        ctx,
      }),
    ),
    "teamMessageBoardPostEvent.reply",
  ],
  [
    "a thread row",
    planOf(
      eventQueries.conversationEventByRowKey.fn({
        args: { postId: POST_ID, teamId: TEAM_ID, rowKey: "reply-1" },
        ctx,
      }),
    ),
    "teamMessageBoardPostEvent.reply",
  ],
  [
    "the mobile circle feed",
    planOf(hostedBlockQueries.circleFeed.fn({ args: { teamId: TEAM_ID, ...PAGE }, ctx })),
    "teamMessageBoardEvent.post",
  ],
  [
    "a mobile thread's post",
    planOf(hostedBlockQueries.thread.fn({ args: { postId: POST_ID }, ctx })),
    "teamMessageBoardPost",
  ],
] as const;

describe("hosted integration blocks", () => {
  it.each(surfaces)("load with every row of %s", (_, { relations }, host) => {
    expect(relations).toEqual(expect.arrayContaining(blockRelations(host)));
  });

  it.each(surfaces)(
    "check slots and tallies from the block side, without scalars, in %s",
    (_, { joins }, host) => {
      const blockJoins = joins.filter(({ path }) => path.startsWith(`${host}.integrationBlocks`));

      expect(blockJoins.length).toBeGreaterThan(0);
      expect(blockJoins.map(({ scalar }) => scalar)).not.toContain(true);
      expect(blockJoins.map(({ flip }) => flip)).toEqual(blockJoins.map(() => false));
    },
  );

  it("carries Connect mirrors with circle chat rows", () => {
    expect(
      queryRelations(circleChatQueries.stream.fn({ args: { teamId: TEAM_ID, ...PAGE }, ctx })),
    ).toContain("circleStreamEntry.message.integrationBlockMirrors");
    expect(
      queryRelations(
        circleChatQueries.paneEvents.fn({
          args: { teamId: TEAM_ID, postId: POST_ID, ...PAGE },
          ctx,
        }),
      ),
    ).toContain("teamMessageBoardPostEvent.reply.integrationBlockMirrors");
  });

  it("carries Connect mirrors with mobile feed rows and thread posts", () => {
    expect(
      queryRelations(hostedBlockQueries.circleFeed.fn({ args: { teamId: TEAM_ID, ...PAGE }, ctx })),
    ).toContain("teamMessageBoardEvent.post.integrationBlockMirrors");
    expect(
      queryRelations(hostedBlockQueries.thread.fn({ args: { postId: POST_ID }, ctx })),
    ).toContain("teamMessageBoardPost.integrationBlockMirrors");
  });
});
