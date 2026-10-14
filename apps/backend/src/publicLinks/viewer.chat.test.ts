import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_USER_ID,
  BRUNO_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import {
  chatMessagePath,
  conversationPath,
  getOpenInWorkspacePermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { seedChatConversation } from "#publicLinks/snapshot/chatTestFixtures";
import { seedChatConversationLink, seedChatMessageLink } from "./chatLinkFixtures";
import { createPublicLinksTestLayer } from "./testFixtures";
import { readPublicLinkViewer } from "./viewer";

const NOT_A_MEMBER = { member: false };

interface ViewAsOptions {
  readonly token: string;
  readonly userId: string;
  readonly workspaceId?: string;
}

const viewAs = ({ token, userId, workspaceId = REINTERSECT_ORG_ID }: ViewAsOptions) =>
  readPublicLinkViewer({ token, userId, workspaceId: Option.some(workspaceId) });

describe("public link share viewer for chat links", () => {
  it.scoped(
    "opens a message link at the message for a circle member and hides it from other members",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId, messageId } = yield* seedChatMessageLink();
      const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
      const workspace = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });
      const path = chatMessagePath({ teamSlug: team.slug, messageId });
      const circleMember = yield* viewAs({ token, userId: BRUNO_USER_ID });
      const fromSandbox = yield* viewAs({
        token,
        userId: BRUNO_USER_ID,
        workspaceId: SANDBOX_ORG_ID,
      });
      const workspaceAdmin = yield* viewAs({ token, userId: AUSTIN_USER_ID });

      expect(circleMember).toStrictEqual({
        member: true,
        url: new URL(path, appUrl).toString(),
        circle: { name: team.name, emoji: team.emoji },
        workspace: null,
      });
      expect(fromSandbox).toStrictEqual({
        member: true,
        url: getOpenInWorkspacePermalink({
          origin: appUrl,
          workspaceId: REINTERSECT_ORG_ID,
          path,
        }),
        circle: { name: team.name, emoji: team.emoji },
        workspace: { name: workspace.name },
      });
      expect(workspaceAdmin).toStrictEqual(NOT_A_MEMBER);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "opens a conversation link at the conversation, and answers no member once it is merged away",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId, postId } = yield* seedChatConversationLink("outcome");
      const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
      const before = yield* viewAs({ token, userId: BRUNO_USER_ID });
      const mergedInto = yield* seedChatConversation({
        teamId,
        title: "Pricing",
        createdAt: minutesAfterBase(9),
      });

      yield* db.teamMessageBoardPost.update({
        where: { id: postId },
        data: { mergedIntoPostId: mergedInto },
      });

      const after = yield* viewAs({ token, userId: BRUNO_USER_ID });
      const answer = { circle: { name: team.name, emoji: team.emoji }, workspace: null };

      expect(before).toStrictEqual({
        member: true,
        url: new URL(conversationPath({ postId, teamSlug: team.slug }), appUrl).toString(),
        ...answer,
      });
      expect(after).toStrictEqual(NOT_A_MEMBER);
      expect(yield* viewAs({ token, userId: AUSTIN_USER_ID })).toStrictEqual(NOT_A_MEMBER);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
