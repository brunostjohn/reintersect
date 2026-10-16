import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_RE_MEMBER_ID,
  BRUNO_RE_USER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runZQL,
  seedPost,
  validParagraphContent,
} from "#__test__/index";
import { integrationBlockMirrorQueries } from "#queries/integrationBlockMirrors";

const OUTSIDER_CTX = {
  memberId: BRUNO_RE_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_RE_USER_ID,
};

type Ctx = typeof FABIA_CTX;

const mirrorFor = (mirrorId: string, ctx: Ctx) =>
  runZQL(integrationBlockMirrorQueries.byId.fn({ args: { mirrorId }, ctx }));

interface SeedMirrorOptions {
  readonly teamId: string;
  readonly postId: string | null;
  readonly commentId?: string;
}

const seedMirror = Effect.fn("test.seedIntegrationBlockMirror")(function* ({
  teamId,
  postId,
  commentId,
}: SeedMirrorOptions) {
  const db = yield* PrismaService;

  const { id } = yield* db.integrationBlockMirror.create({
    data: {
      id: createId(),
      originBlockId: createId(),
      peerId: createId(),
      organizationId: REINTERSECT_ORG_ID,
      teamId,
      postId,
      commentId: commentId ?? null,
      appId: createId(),
      appName: "Deploy board",
      originWorkspaceName: "Rocicorp",
      blockType: "deploy",
      title: "Deploy web",
      summary: "web v2.4.0 is on canary.",
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: "web v2.4.0" }, content: [] },
      revision: 2,
    },
    select: { id: true },
  });

  return id;
});

describe("integrationBlockMirrors.byId", () => {
  it.effect(
    "shows a mirrored block to members of the mirrored circle and nobody else",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sharedPostId = yield* seedPost({ teamId: ALL_HANDS_TEAM_ID });
        const privatePostId = yield* seedPost({ teamId: BRUNO_TEAM_ID });
        const comment = yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            authorId: FABIA_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        const shared = yield* seedMirror({ teamId: ALL_HANDS_TEAM_ID, postId: sharedPostId });
        const onReply = yield* seedMirror({
          teamId: ALL_HANDS_TEAM_ID,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          commentId: comment.id,
        });
        const hidden = yield* seedMirror({ teamId: BRUNO_TEAM_ID, postId: privatePostId });
        const chatMessage = yield* db.teamMessageBoardPostComment.create({
          data: {
            teamId: ALL_HANDS_TEAM_ID,
            authorId: FABIA_MEMBER_ID,
            content: validParagraphContent,
          },
        });
        const inChat = yield* seedMirror({
          teamId: ALL_HANDS_TEAM_ID,
          postId: null,
          commentId: chatMessage.id,
        });

        expect(yield* mirrorFor(shared, FABIA_CTX)).toMatchObject({
          id: shared,
          appName: "Deploy board",
          originWorkspaceName: "Rocicorp",
          revision: 2,
        });
        expect((yield* mirrorFor(onReply, AUSTIN_CTX))?.id).toBe(onReply);
        expect(yield* mirrorFor(shared, OUTSIDER_CTX)).toBeUndefined();
        expect((yield* mirrorFor(hidden, BRUNO_CTX))?.id).toBe(hidden);
        expect(yield* mirrorFor(hidden, FABIA_CTX)).toBeUndefined();
        expect((yield* mirrorFor(inChat, AUSTIN_CTX))?.id).toBe(inChat);
        expect(yield* mirrorFor(inChat, OUTSIDER_CTX)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
