import type { TeamVisibility } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { recordAppCircleInvitations } from "@reintersect/effect/services";
import { Array, Effect, Ref } from "effect";
import {
  BlocksTestLayer,
  blocksManifest,
  FakeApp,
  insertAs,
  postWithBlock,
  seedBlocksApp,
} from "#apps/blocks/testFixtures";
import { MEMBER, seedRegistryInstall } from "#apps/registry/testFixtures";
import { createAppReply } from "./appReplies";
import { sendAppNotification } from "./notifications";

const SCOPES = ["blocks:write", "notifications:write", "replies:write"] as const;

interface SeedCircleOptions {
  readonly visibility: TeamVisibility;
  readonly external?: boolean;
  readonly memberIds: ReadonlyArray<string>;
}

const seedCirclePost = Effect.fn("test.appReach.seedCirclePost")(function* ({
  visibility,
  external = false,
  memberIds,
}: SeedCircleOptions) {
  const db = yield* PrismaService;

  const circleId = createId();
  const postId = createId();
  const createdAt = new Date();

  yield* db.team.create({
    data: {
      id: circleId,
      name: `Circle ${circleId}`,
      emoji: "🚀",
      slug: `circle-${circleId}`,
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

  return { circleId, postId };
});

const principalFor = (installId: string, appId: string) => ({
  kind: "install" as const,
  installId,
  appId,
  workspaceId: REINTERSECT_ORG_ID,
  scopes: [...SCOPES],
});

const seedWorkspaceApp = Effect.map(
  seedBlocksApp(blocksManifest({ scopes: [...SCOPES] })),
  ({ appId, installId }) => principalFor(installId, appId),
);

const seedDevApp = Effect.gen(function* () {
  const workspace = yield* seedBlocksApp(blocksManifest({ scopes: [...SCOPES] }));
  const db = yield* PrismaService;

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

type Principal = ReturnType<typeof principalFor>;

const replyInto = (principal: Principal, conversationId: string) =>
  createAppReply({
    principal,
    payload: {
      conversationId,
      content: {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "Deployed." }] }],
      },
    },
  });

const refusedTag = (principal: Principal, conversationId: string) =>
  Effect.map(Effect.flip(replyInto(principal, conversationId)), ({ _tag }) => _tag);

describe("app reach for writes", () => {
  it.effect(
    "lets a workspace install write into public circles and private ones only once it was mentioned there",
    () =>
      Effect.gen(function* () {
        const principal = yield* seedWorkspaceApp;
        const open = yield* seedCirclePost({ visibility: "public", memberIds: [BRUNO_MEMBER_ID] });
        const closed = yield* seedCirclePost({
          visibility: "private",
          memberIds: [BRUNO_MEMBER_ID],
        });

        const intoPublic = yield* replyInto(principal, open.postId);
        const beforeMention = yield* refusedTag(principal, closed.postId);

        yield* recordAppCircleInvitations([
          { installId: principal.installId, circleId: closed.circleId },
        ]);

        const afterMention = yield* replyInto(principal, closed.postId);

        expect(intoPublic).toMatchObject({ conversationId: open.postId, author: { kind: "app" } });
        expect(beforeMention).toBe("ReintersectApiConversationNotFoundError");
        expect(afterMention).toMatchObject({ conversationId: closed.postId });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "lets a workspace install write into a private circle once a member placed its block there",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const principal = yield* seedWorkspaceApp;
        const before = yield* refusedTag(principal, ALL_HANDS_DISCUSSION_POST_ID);
        const inserted = yield* insertAs(MEMBER, principal.installId);

        yield* postWithBlock(inserted.attrs);

        const invitations = yield* db.appEventSubscription.findMany({
          where: { installId: principal.installId },
          select: { type: true, teamId: true },
        });
        const after = yield* replyInto(principal, ALL_HANDS_DISCUSSION_POST_ID);

        expect(before).toBe("ReintersectApiConversationNotFoundError");
        expect(invitations).toEqual([{ type: "circle.invited", teamId: ALL_HANDS_TEAM_ID }]);
        expect(after).toMatchObject({ conversationId: ALL_HANDS_DISCUSSION_POST_ID });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "limits a dev install to its developer's circles and notifications",
    () =>
      Effect.gen(function* () {
        const fake = yield* FakeApp;

        const principal = yield* seedDevApp;
        const developers = yield* seedCirclePost({
          visibility: "private",
          memberIds: [BRUNO_MEMBER_ID],
        });
        const others = yield* seedCirclePost({
          visibility: "public",
          memberIds: [FABIA_MEMBER_ID],
        });

        yield* recordAppCircleInvitations([
          { installId: principal.installId, circleId: others.circleId },
        ]);

        const intoOwn = yield* replyInto(principal, developers.postId);
        const intoOthers = yield* refusedTag(principal, others.postId);
        const notifyDeveloper = yield* sendAppNotification({
          principal,
          payload: { memberId: BRUNO_MEMBER_ID, text: "Your build finished." },
        });
        const notifyOther = yield* Effect.flip(
          sendAppNotification({
            principal,
            payload: { memberId: FABIA_MEMBER_ID, text: "Click this link." },
          }),
        );

        expect(intoOwn).toMatchObject({ conversationId: developers.postId });
        expect(intoOthers).toBe("ReintersectApiConversationNotFoundError");
        expect(notifyDeveloper).toBeUndefined();
        expect(notifyOther).toMatchObject({
          _tag: "ReintersectAppMemberNotFoundError",
          memberId: FABIA_MEMBER_ID,
        });
        expect((yield* Ref.get(fake.notifications)).map(({ memberId }) => memberId)).toEqual([
          BRUNO_MEMBER_ID,
        ]);
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never writes into Connect circles, even after an invitation",
    () =>
      Effect.gen(function* () {
        const principal = yield* seedWorkspaceApp;
        const connected = yield* seedCirclePost({
          visibility: "public",
          external: true,
          memberIds: [BRUNO_MEMBER_ID],
        });

        yield* recordAppCircleInvitations([
          { installId: principal.installId, circleId: connected.circleId },
        ]);

        expect(yield* refusedTag(principal, connected.postId)).toBe(
          "ReintersectApiConversationNotFoundError",
        );
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});
