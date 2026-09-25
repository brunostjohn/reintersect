import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { eventQueries } from "#queries/events";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

describe("events agent execution history", () => {
  it.effect(
    "includes execution events across timeline reads and authorizes the linked run",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const id = deterministicUlid(Date.UTC(2031, 0, 1), "agent-execution");
        const conversationId = createId();
        const postId = ALL_HANDS_DISCUSSION_POST_ID;
        const teamId = ALL_HANDS_TEAM_ID;
        yield* db.memberAgentConversation.create({
          data: {
            id: conversationId,
            memberId: FABIA_MEMBER_ID,
            organizationId: REINTERSECT_ORG_ID,
            purpose: "execute",
            initiatedFromPostId: postId,
            title: "Execute the post",
          },
        });
        yield* db.teamMessageBoardPostEvent.create({
          data: {
            id,
            rootPostId: postId,
            kind: "agentExecutionStarted",
            sortPath: id,
            actorMemberId: FABIA_MEMBER_ID,
            agentConversationId: conversationId,
          },
        });

        const args = { postId, teamId, limit: 1, dir: "backward" as const, start: null };
        const read = () =>
          runZQL(eventQueries.conversationEventById.fn({ args: { postId, teamId, id }, ctx }));
        const privateRun = yield* read();
        expect(privateRun?.id).toBe(id);
        expect(privateRun?.agentConversation).toBeNull();

        yield* db.sharedCircleToMemberAgentConversation.create({
          data: {
            conversationId,
            teamId,
            permission: "readWrite",
            grantedById: FABIA_MEMBER_ID,
          },
        });

        const page = yield* runZQL(eventQueries.conversationEvents.fn({ args, ctx }));
        const cursors = yield* runZQL(eventQueries.conversationEventCursors.fn({ args, ctx }));
        const single = yield* read();
        const row = yield* runZQL(
          eventQueries.conversationEventByRowKey.fn({ args: { postId, teamId, rowKey: id }, ctx }),
        );

        expect(page).toHaveLength(1);
        expect(cursors.map((event) => event.id)).toEqual([id]);
        for (const event of [page[0], single, row]) {
          expect(event).toMatchObject({
            id,
            kind: "agentExecutionStarted",
            actorMemberId: FABIA_MEMBER_ID,
            agentConversation: { id: conversationId, title: "Execute the post" },
          });
        }

        const denied = yield* runZQL(
          eventQueries.conversationEvents.fn({
            args,
            ctx: { memberId: "outsider", userId: "outsider", orgId: SANDBOX_ORG_ID },
          }),
        );
        expect(denied).toEqual([]);

        yield* db.sharedCircleToMemberAgentConversation.deleteMany({ where: { conversationId } });
        expect((yield* read())?.agentConversation).toBeNull();

        yield* db.memberAgentConversation.update({
          where: { id: conversationId },
          data: { memberId: BRUNO_MEMBER_ID, deletedAt: new Date() },
        });
        const softDeleted = yield* read();
        expect(softDeleted?.id).toBe(id);
        expect(softDeleted?.agentConversation).toBeNull();

        yield* db.memberAgentConversation.delete({ where: { id: conversationId } });
        const deleted = yield* read();
        expect(deleted).toMatchObject({ id, agentConversationId: null });
        expect(deleted?.agentConversation).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
