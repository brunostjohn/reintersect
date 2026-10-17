import type { ReintersectJsonObject } from "@reintersect/api";
import type { TeamVisibility } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { recordAppCircleInvitations } from "@reintersect/effect/services";
import { Array, Effect } from "effect";
import { BlocksTestLayer, blocksManifest, seedBlocksApp } from "#apps/blocks/testFixtures";
import { seedRegistryInstall } from "#apps/registry/testFixtures";
import { createAppReply } from "#public/apps/appReplies";

const SCOPES = ["replies:write"] as const;

interface SeedCircleOptions {
  readonly visibility: TeamVisibility;
  readonly external?: boolean;
  readonly memberIds: ReadonlyArray<string>;
}

const seedCirclePost = Effect.fn("test.mentionReach.seedCirclePost")(function* ({
  visibility,
  external = false,
  memberIds,
}: SeedCircleOptions) {
  const db = yield* PrismaService;

  const circleId = createId();
  const postId = createId();
  const slug = `circle-${circleId}`;
  const createdAt = new Date();

  yield* db.team.create({
    data: {
      id: circleId,
      name: `Circle ${circleId}`,
      emoji: "🔒",
      slug,
      orgId: REINTERSECT_ORG_ID,
      visibility,
      external,
      createdAt,
      head: { create: { createdAt } },
      teamMembers: {
        create: Array.map(memberIds, (memberId) => ({ memberId, role: "member" as const })),
      },
    },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      title: { type: "doc", content: [{ type: "paragraph" }] },
      content: { type: "doc", content: [{ type: "paragraph" }] },
      teamId: circleId,
      authorId: memberIds[0] ?? BRUNO_MEMBER_ID,
    },
  });

  return { circleId, postId, slug };
});

const principalFor = (installId: string, appId: string) => ({
  kind: "install" as const,
  installId,
  appId,
  workspaceId: REINTERSECT_ORG_ID,
  scopes: [...SCOPES],
});

type Principal = ReturnType<typeof principalFor>;

const seedWorkspaceApp = Effect.map(
  seedBlocksApp(blocksManifest({ scopes: [...SCOPES] })),
  ({ appId, installId }) => principalFor(installId, appId),
);

const seedDevApp = Effect.gen(function* () {
  const db = yield* PrismaService;

  const workspace = yield* seedBlocksApp(blocksManifest({ scopes: [...SCOPES] }));
  const { versionId } = yield* db.appInstall.findUniqueOrThrow({
    where: { id: workspace.installId },
    select: { versionId: true },
  });
  const dev = yield* seedRegistryInstall({
    appId: workspace.appId,
    versionId,
    kind: "DevMember",
    scopes: [...SCOPES],
  });

  return principalFor(dev.id, workspace.appId);
});

const replyMentioning = (
  principal: Principal,
  conversationId: string,
  ...mentions: ReadonlyArray<ReintersectJsonObject>
) =>
  createAppReply({
    principal,
    payload: {
      conversationId,
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: Array.map(mentions, (attrs) => ({ type: "mention", attrs })),
          },
        ],
      },
    },
  });

const refusedTag = (principal: Principal, conversationId: string, mention: ReintersectJsonObject) =>
  Effect.map(Effect.flip(replyMentioning(principal, conversationId, mention)), ({ _tag }) => _tag);

describe("app reply mentions follow app reach", () => {
  it.effect(
    "hides an uninvited private circle and its conversations by slug and by id until the app is invited",
    () =>
      Effect.gen(function* () {
        const principal = yield* seedWorkspaceApp;
        const open = yield* seedCirclePost({ visibility: "public", memberIds: [BRUNO_MEMBER_ID] });
        const closed = yield* seedCirclePost({
          visibility: "private",
          memberIds: [BRUNO_MEMBER_ID],
        });

        const bySlug = yield* refusedTag(principal, open.postId, {
          itemType: "circle",
          slug: closed.slug,
        });
        const byId = yield* refusedTag(principal, open.postId, {
          itemType: "circle",
          id: closed.circleId,
        });
        const conversation = yield* refusedTag(principal, open.postId, {
          itemType: "conversation",
          id: closed.postId,
        });
        const publicCircle = yield* replyMentioning(principal, open.postId, {
          itemType: "circle",
          id: open.circleId,
        });

        yield* recordAppCircleInvitations([
          { installId: principal.installId, circleId: closed.circleId },
        ]);

        const invited = yield* replyMentioning(
          principal,
          open.postId,
          { itemType: "circle", slug: closed.slug },
          { itemType: "conversation", id: closed.postId },
        );

        expect([bySlug, byId, conversation]).toEqual([
          "ReintersectApiCircleMentionUnavailableError",
          "ReintersectApiMentionUnavailableError",
          "ReintersectApiMentionUnavailableError",
        ]);
        expect(publicCircle).toMatchObject({ conversationId: open.postId });
        expect(invited).toMatchObject({ conversationId: open.postId });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never resolves a Connect circle or its conversations, even after an invitation",
    () =>
      Effect.gen(function* () {
        const principal = yield* seedWorkspaceApp;
        const open = yield* seedCirclePost({ visibility: "public", memberIds: [BRUNO_MEMBER_ID] });
        const connected = yield* seedCirclePost({
          visibility: "public",
          external: true,
          memberIds: [BRUNO_MEMBER_ID],
        });

        yield* recordAppCircleInvitations([
          { installId: principal.installId, circleId: connected.circleId },
        ]);

        const circle = yield* refusedTag(principal, open.postId, {
          itemType: "circle",
          id: connected.circleId,
        });
        const conversation = yield* refusedTag(principal, open.postId, {
          itemType: "conversation",
          id: connected.postId,
        });

        expect([circle, conversation]).toEqual([
          "ReintersectApiMentionUnavailableError",
          "ReintersectApiMentionUnavailableError",
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a dev install mention only its developer's circles",
    () =>
      Effect.gen(function* () {
        const principal = yield* seedDevApp;
        const own = yield* seedCirclePost({ visibility: "private", memberIds: [BRUNO_MEMBER_ID] });
        const others = yield* seedCirclePost({
          visibility: "public",
          memberIds: [FABIA_MEMBER_ID],
        });

        const outside = yield* refusedTag(principal, own.postId, {
          itemType: "circle",
          id: others.circleId,
        });
        const inside = yield* replyMentioning(principal, own.postId, {
          itemType: "circle",
          id: own.circleId,
        });

        expect(outside).toBe("ReintersectApiMentionUnavailableError");
        expect(inside).toMatchObject({ conversationId: own.postId });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});
