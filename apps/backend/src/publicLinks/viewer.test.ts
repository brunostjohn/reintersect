import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import {
  agentConversationPath,
  conversationPath,
  getOpenInWorkspacePermalink,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { createPublicLinksTestLayer, seedPassportLink, seedPostLink } from "./testFixtures";
import { readPublicLinkViewer } from "./viewer";

const NOT_A_MEMBER = { member: false };

interface ViewAsOptions {
  readonly token: string;
  readonly userId: string;
  readonly workspaceId?: string;
}

const viewAs = ({ token, userId, workspaceId = REINTERSECT_ORG_ID }: ViewAsOptions) =>
  readPublicLinkViewer({ token, userId, workspaceId: Option.some(workspaceId) });

const seedChatLink = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.create({
    data: { memberId: FABIA_MEMBER_ID, organizationId: REINTERSECT_ORG_ID, title: "Research" },
  });
  const token = yield* generateShareToken;

  yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "agentChat",
      token,
      agentConversationId: conversation.id,
      title: "Research notes",
      createdById: FABIA_MEMBER_ID,
      snapshotAt: minutesAfterBase(1),
    },
  });

  return { token, conversationId: conversation.id };
});

describe("public link share viewer", () => {
  it.scoped(
    "opens a post link in the app for a circle member and hides it from other members",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId, postId } = yield* seedPostLink();
      const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
      const circleMember = yield* viewAs({ token, userId: BRUNO_USER_ID });
      const workspaceAdmin = yield* viewAs({ token, userId: AUSTIN_USER_ID });

      expect(circleMember).toStrictEqual({
        member: true,
        url: new URL(conversationPath({ postId, teamSlug: team.slug }), appUrl).toString(),
        circle: { name: team.name, emoji: team.emoji },
        workspace: null,
      });
      expect(workspaceAdmin).toStrictEqual(NOT_A_MEMBER);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "routes a member through their other workspace and refuses people outside it",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, teamId, postId } = yield* seedPostLink();
      const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
      const workspace = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });
      const outsider = yield* db.user.create({
        data: { name: "Outsider", email: "outsider@example.com", emailVerified: true },
      });
      const fromSandbox = yield* viewAs({
        token,
        userId: BRUNO_USER_ID,
        workspaceId: SANDBOX_ORG_ID,
      });
      const fromOutside = yield* viewAs({ token, userId: outsider.id });

      expect(fromSandbox).toStrictEqual({
        member: true,
        url: getOpenInWorkspacePermalink({
          origin: appUrl,
          workspaceId: REINTERSECT_ORG_ID,
          path: conversationPath({ postId, teamSlug: team.slug }),
        }),
        circle: { name: team.name, emoji: team.emoji },
        workspace: { name: workspace.name },
      });
      expect(fromOutside).toStrictEqual(NOT_A_MEMBER);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "opens a chat link for its owner and the people it is shared with",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, conversationId } = yield* seedChatLink;
      const beforeShare = yield* viewAs({ token, userId: BRUNO_USER_ID });

      yield* db.sharedMemberToMemberAgentConversation.create({
        data: { memberId: BRUNO_MEMBER_ID, conversationId, permission: "read" },
      });

      const afterShare = yield* viewAs({ token, userId: BRUNO_USER_ID });

      expect(beforeShare).toStrictEqual(NOT_A_MEMBER);
      expect(afterShare).toStrictEqual({
        member: true,
        url: new URL(agentConversationPath({ conversationId }), appUrl).toString(),
        circle: { name: "Research notes", emoji: "" },
        workspace: null,
      });
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "answers a passport link with the workspace, opening the bearer's passport or the app home",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token } = yield* seedPassportLink();
      const workspace = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });
      const outsider = yield* db.user.create({
        data: { name: "Outsider", email: "passport-outsider@example.com", emailVerified: true },
      });
      const bearer = yield* viewAs({ token, userId: FABIA_USER_ID });
      const colleague = yield* viewAs({ token, userId: BRUNO_USER_ID });
      const fromSandbox = yield* viewAs({
        token,
        userId: AUSTIN_USER_ID,
        workspaceId: SANDBOX_ORG_ID,
      });
      const fromOutside = yield* viewAs({ token, userId: outsider.id });
      const workspaceAnswer = { circle: { name: workspace.name, emoji: "" }, workspace: null };

      expect(bearer).toStrictEqual({
        member: true,
        url: new URL("/passport", appUrl).toString(),
        ...workspaceAnswer,
      });
      expect(colleague).toStrictEqual({
        member: true,
        url: new URL("/", appUrl).toString(),
        ...workspaceAnswer,
      });
      expect(fromSandbox).toStrictEqual({
        member: true,
        url: getOpenInWorkspacePermalink({
          origin: appUrl,
          workspaceId: REINTERSECT_ORG_ID,
          path: "/",
        }),
        ...workspaceAnswer,
      });
      expect(fromOutside).toStrictEqual(NOT_A_MEMBER);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "treats a link that is no longer live as not a member",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token } = yield* seedPostLink();

      yield* db.organization.update({
        where: { id: REINTERSECT_ORG_ID },
        data: { publicLinksEnabled: false },
      });

      const viewer = yield* viewAs({ token, userId: BRUNO_USER_ID });

      expect(viewer).toStrictEqual(NOT_A_MEMBER);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
