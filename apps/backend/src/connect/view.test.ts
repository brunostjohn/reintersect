import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { ConnectLinkInvalidError, NotFoundError } from "@reintersect/effect/errors";
import { connectConversationUrl } from "@reintersect/effect/schema";
import { deriveAvatarKey, deriveViewAssetKey, shareUrl } from "@reintersect/effect/utils";
import { Array, DateTime, Effect, Exit, Layer } from "effect";
import {
  createFileUpload,
  createServerTestLayer,
  seedAppConversation,
  seedAppStream,
} from "#__test__/index";
import { rotateLink } from "./link";
import { BRUNO_OWNER_FABIA_MEMBER, BRUNO_PAID, seedHostCircle } from "./testFixtures";
import { loadViewConversation } from "./view";
import { loadViewCircle } from "./viewCircle";
import { loadViewConversations } from "./viewIndex";
import { loadViewReplies } from "./viewReplies";
import {
  minutesAfterBase,
  paragraphDocument,
  seedConnection,
  seedCrossableDecision,
  seedPost,
  seedReply,
} from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const HEAD = ViewWindowRequest.Head();

const textRun = (text: string) => ({ type: "text", text });

const textParagraph = (...texts: ReadonlyArray<string>) => ({
  type: "paragraph",
  content: Array.map(texts, textRun),
});

interface MentionNodeOptions {
  readonly itemType: "person" | "post";
  readonly id: string;
  readonly text: string;
  readonly contextLabel?: string;
}

const mentionNode = ({ itemType, id, text, contextLabel }: MentionNodeOptions) => ({
  type: "mention",
  attrs: { itemType, id, text, emoji: null, contextLabel: contextLabel ?? null },
});

const replyQuote = (replyId: string, excerpt: string) => ({
  type: "quote",
  attrs: {
    source: { kind: "reply", id: replyId },
    anchor: { exact: excerpt, prefix: "", suffix: "", start: 0 },
  },
  content: [textParagraph(excerpt)],
});

describe("connect read-only view", () => {
  it.effect("returns the host circle for a valid key", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, slackPeerId } = yield* seedConnection;

      const decided = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
      });

      yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Open question",
        createdAt: minutesAfterBase(1),
      });
      yield* seedCrossableDecision({ postId: decided.id, titleText: "Launch on Friday" });

      const appStreamId = yield* seedAppStream({ teamId });

      yield* seedAppConversation({
        teamId,
        appStreamId,
        lastAppActivityAt: minutesAfterBase(5),
      });

      const circle = yield* loadViewCircle({ connectionId, key });

      expect(circle).toStrictEqual({
        connectionId,
        circleName: "Launch partners",
        circleEmoji: "🤝",
        circleDescription: null,
        bannerUrl: null,
        bannerSeed: `launch-${teamId}`,
        hostOrganizationId: REINTERSECT_ORG_ID,
        hostWorkspaceName: "Reintersect",
        hostWorkspaceLogoUrl: circle.hostWorkspaceLogoUrl,
        peers: [
          {
            id: slackPeerId,
            organizationId: null,
            name: "Rocicorp",
            kind: "slack",
            status: "active",
            avatarUrl: null,
          },
        ],
        memberCount: 2,
        members: circle.members,
        recentAuthors: circle.recentAuthors,
        status: "active",
        endedAt: null,
        conversationCount: 2,
        decisionCount: 1,
        surface: "chat",
      });
      expect(Array.map(circle.recentAuthors, ({ id }) => id)).toStrictEqual([
        FABIA_MEMBER_ID,
        BRUNO_MEMBER_ID,
      ]);
      expect(circle.members).toHaveLength(2);
      expect(circle.members).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: BRUNO_MEMBER_ID, kind: "member" }),
          expect.objectContaining({ id: FABIA_MEMBER_ID, kind: "member" }),
        ]),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("rejects a wrong key and a rotated key", () =>
    Effect.gen(function* () {
      const { connectionId, key } = yield* seedConnection;

      expect(yield* Effect.exit(loadViewCircle({ connectionId, key: `${key}x` }))).toStrictEqual(
        Exit.fail(new ConnectLinkInvalidError()),
      );
      expect(
        yield* Effect.exit(
          loadViewConversations({ connectionId: "missing", key, request: HEAD, limit: 10 }),
        ),
      ).toStrictEqual(Exit.fail(new ConnectLinkInvalidError()));

      yield* rotateLink({ connectionId, paid: BRUNO_PAID });

      expect(yield* Effect.exit(loadViewCircle({ connectionId, key }))).toStrictEqual(
        Exit.fail(new ConnectLinkInvalidError()),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("excludes app-stream conversations and internal replies", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      const post = yield* seedPost({
        teamId,
        authorId: externalActorId,
        title: "Sync is slow",
        createdAt: minutesAfterBase(0),
      });
      const shared = yield* seedReply({
        postId: post.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Looking now",
      });
      const internal = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Their plan is the old one",
        internal: true,
      });

      yield* seedReply({
        postId: post.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(4),
        text: "Under an internal reply",
        parent: internal,
      });
      yield* seedReply({
        postId: post.id,
        authorId: externalActorId,
        createdAt: minutesAfterBase(5),
        text: "Thanks",
        parent: shared,
      });
      yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(6),
        text: "Fixed",
      });

      const appStreamId = yield* seedAppStream({ teamId });
      const appPostId = yield* seedAppConversation({
        teamId,
        appStreamId,
        lastAppActivityAt: minutesAfterBase(30),
      });

      const page = yield* loadViewConversations({ connectionId, key, request: HEAD, limit: 10 });

      expect(page).toMatchObject({
        items: [{ id: post.id, title: "Sync is slow", replyCount: 3, decision: null }],
        olderCursor: null,
        newerCursor: null,
        anchorId: null,
      });
      expect(page.items[0]?.lastActivityAt).toStrictEqual(DateTime.unsafeMake(minutesAfterBase(6)));

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const replies = yield* loadViewReplies({
        connectionId,
        key,
        postId: post.id,
        request: HEAD,
        limit: 10,
      });

      expect(conversation.author).toStrictEqual({
        id: externalActorId,
        name: "Aaron",
        avatarUrl: "https://avatars.slack-edge.com/aaron.png",
        kind: "external",
        workspaceName: "Rocicorp",
        peerKind: "slack",
      });
      expect(replies.items).toMatchObject([
        { kind: "reply", content: paragraphDocument("Looking now"), repliesToId: null },
        { kind: "reply", content: paragraphDocument("Thanks"), repliesToId: shared.id },
        { kind: "reply", content: paragraphDocument("Fixed"), repliesToId: null },
      ]);
      expect(replies.items[0]).toMatchObject({
        author: {
          id: BRUNO_MEMBER_ID,
          kind: "member",
          workspaceName: "Reintersect",
          peerKind: null,
        },
      });
      expect(conversation.replyCount).toBe(3);
      expect(conversation.lastActivityAt).toStrictEqual(DateTime.unsafeMake(minutesAfterBase(6)));
      expect(conversation.participants).toHaveLength(3);
      expect(Array.map(conversation.participants, ({ id }) => id)).toEqual(
        expect.arrayContaining([BRUNO_MEMBER_ID, externalActorId, FABIA_MEMBER_ID]),
      );
      expect(conversation).not.toHaveProperty("replies");

      expect(
        yield* Effect.exit(loadViewConversation({ connectionId, key, postId: appPostId })),
      ).toStrictEqual(
        Exit.fail(new NotFoundError({ message: "The conversation is not part of this circle" })),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("carries the post's edit time on the index card and on the conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

      const editedAt = minutesAfterBase(4);
      const edited = yield* seedPost({
        teamId,
        authorId: externalActorId,
        title: "Edited later",
        createdAt: minutesAfterBase(0),
      });
      const untouched = yield* seedPost({
        teamId,
        authorId: externalActorId,
        title: "Never edited",
        createdAt: minutesAfterBase(1),
      });

      yield* db.teamMessageBoardPost.update({ where: { id: edited.id }, data: { editedAt } });

      const page = yield* loadViewConversations({ connectionId, key, request: HEAD, limit: 10 });
      const conversation = yield* loadViewConversation({ connectionId, key, postId: edited.id });

      expect(Array.map(page.items, (item) => ({ id: item.id, editedAt: item.editedAt }))).toEqual(
        expect.arrayContaining([
          { id: edited.id, editedAt: DateTime.unsafeMake(editedAt) },
          { id: untouched.id, editedAt: null },
        ]),
      );
      expect(conversation.editedAt).toStrictEqual(DateTime.unsafeMake(editedAt));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "counts whole-item reactions with custom emoji and lists referenced files by resource id",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { teamId, connectionId, key, linkNonce } = yield* seedConnection;

        const post = yield* seedPost({
          teamId,
          authorId: BRUNO_MEMBER_ID,
          title: "Screenshots",
          createdAt: minutesAfterBase(0),
        });
        const replyFile = yield* createFileUpload({
          fileName: "trace.png",
          mimeType: "image/png",
          fileSize: 2048,
        });
        const strayFile = yield* createFileUpload({ fileName: "private.pdf" });
        const reply = yield* seedReply({
          postId: post.id,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(1),
          text: "Trace attached",
          content: {
            type: "doc",
            content: [
              { type: "image", attrs: { id: replyFile.id } },
              { type: "file", attrs: { id: strayFile.id } },
            ],
          },
        });

        yield* db.fileUpload.update({
          where: { id: replyFile.id },
          data: { uploadLocation: "Comment", locationId: reply.id },
        });

        const { id: createdByTeamMemberId } = yield* db.teamMember.findFirstOrThrow({
          where: { teamId, memberId: FABIA_MEMBER_ID },
        });

        yield* db.teamMessageBoardPostCommentReaction.createMany({
          data: [
            {
              commentId: reply.id,
              createdByTeamMemberId,
              emoji: "👍",
              createdAt: minutesAfterBase(2),
            },
            {
              commentId: reply.id,
              createdByTeamMemberId,
              emoji: "🎉",
              createdAt: minutesAfterBase(3),
            },
            {
              commentId: reply.id,
              createdByTeamMemberId,
              emoji: "👍",
              createdAt: minutesAfterBase(4),
            },
            {
              commentId: reply.id,
              createdByTeamMemberId,
              emoji: "custom:emoji_party",
              createdAt: minutesAfterBase(5),
            },
          ],
        });
        yield* db.teamMessageBoardPostReaction.createMany({
          data: [
            { postId: post.id, createdByTeamMemberId, emoji: "🚀" },
            { postId: post.id, createdByTeamMemberId, emoji: "custom:emoji_party" },
          ],
        });

        const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
        const replies = yield* loadViewReplies({
          connectionId,
          key,
          postId: post.id,
          request: HEAD,
          limit: 10,
        });
        const assetKey = deriveViewAssetKey({ nonce: linkNonce, fileId: replyFile.id });
        const fabiaReacted = (emoji: string) => ({ emoji, count: 1, names: ["Fabia Becaus"] });

        expect(conversation.reactions).toStrictEqual([
          fabiaReacted("🚀"),
          fabiaReacted("custom:emoji_party"),
        ]);
        expect(replies.items).toMatchObject([
          {
            kind: "reply",
            reactions: [fabiaReacted("👍"), fabiaReacted("🎉"), fabiaReacted("custom:emoji_party")],
            fileIds: [replyFile.id],
          },
        ]);
        expect(Object.keys(replies.resources.files)).toStrictEqual([replyFile.id]);
        expect(replies.resources.files[replyFile.id]).toMatchObject({
          kind: "image",
          name: "trace.png",
          size: 2048,
          mimeType: "image/png",
          url: `/connect/asset/${connectionId}/${assetKey}/${replyFile.id}`,
        });
        expect(JSON.stringify(replies)).not.toContain(replyFile.objectUrl);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("hides mentions and quotes of conversations outside the shared circle", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
      });
      const privateReply = yield* seedReply({
        postId: privatePost.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Offer forty million",
      });
      const sharedPost = yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(2),
      });
      const sharedReply = yield* seedReply({
        postId: sharedPost.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Ship on Friday",
      });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Weekly sync",
        createdAt: minutesAfterBase(4),
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                mentionNode({ itemType: "person", id: FABIA_MEMBER_ID, text: "Fabia" }),
                textRun(" compare "),
                mentionNode({
                  itemType: "post",
                  id: privatePost.id,
                  text: "Acquisition shortlist",
                  contextLabel: "Secret board",
                }),
                textRun(" with "),
                mentionNode({
                  itemType: "post",
                  id: sharedPost.id,
                  text: "Launch plan",
                  contextLabel: "Launch partners",
                }),
              ],
            },
            replyQuote(privateReply.id, "Offer forty million"),
            replyQuote(sharedReply.id, "Ship on Friday"),
          ],
        },
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const serialized = JSON.stringify(conversation.content);

      expect(conversation.content).toStrictEqual({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              mentionNode({ itemType: "person", id: FABIA_MEMBER_ID, text: "Fabia" }),
              textRun(" compare "),
              textRun("a conversation"),
              textRun(" with "),
              mentionNode({
                itemType: "post",
                id: sharedPost.id,
                text: "Launch plan",
                contextLabel: "Launch partners",
              }),
            ],
          },
          {
            type: "blockquote",
            content: [textParagraph("A quote from a conversation that is not shared here")],
          },
          replyQuote(sharedReply.id, "Ship on Friday"),
        ],
      });
      expect(serialized).not.toContain(privatePost.id);
      expect(serialized).not.toContain(privateReply.id);
      expect(serialized).not.toContain("Secret board");
      expect(serialized).not.toContain("forty million");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps serving reads after the Slack peer disconnects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, slackPeerId } = yield* seedConnection;

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Archive",
        createdAt: minutesAfterBase(0),
      });

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "disconnected", disconnectedAt: minutesAfterBase(1) },
      });

      const circle = yield* loadViewCircle({ connectionId, key });
      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });

      expect(circle.status).toBe("disconnected");
      expect(circle.endedAt).toStrictEqual(DateTime.unsafeMake(minutesAfterBase(1)));
      expect(circle.peers).toMatchObject([{ id: slackPeerId, status: "disconnected" }]);
      expect(conversation.title).toBe("Archive");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "summarises a conversation with its decision, a trimmed preview and its top repliers",
    () =>
      Effect.gen(function* () {
        const { teamId, connectionId, key, externalActorId } = yield* seedConnection;

        const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
        const privatePost = yield* seedPost({
          teamId: privateCircleId,
          authorId: BRUNO_MEMBER_ID,
          title: "Acquisition shortlist",
          createdAt: minutesAfterBase(0),
        });
        const post = yield* seedPost({
          teamId,
          authorId: externalActorId,
          title: "Rollout",
          createdAt: minutesAfterBase(1),
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  textRun("Compare with "),
                  mentionNode({
                    itemType: "post",
                    id: privatePost.id,
                    text: "Acquisition shortlist",
                  }),
                ],
              },
              ...Array.makeBy(40, (index) => textParagraph(`Rollout step ${index + 1}.`)),
            ],
          },
        });
        const first = yield* seedReply({
          postId: post.id,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(2),
          text: "One",
        });

        yield* seedReply({
          postId: post.id,
          authorId: BRUNO_MEMBER_ID,
          createdAt: minutesAfterBase(3),
          text: "Two",
        });
        yield* seedReply({
          postId: post.id,
          authorId: externalActorId,
          createdAt: minutesAfterBase(4),
          text: "Three",
          parent: first,
        });
        yield* seedReply({
          postId: post.id,
          authorId: FABIA_MEMBER_ID,
          createdAt: minutesAfterBase(5),
          text: "Only for us",
          internal: true,
        });
        yield* seedCrossableDecision({
          postId: post.id,
          titleText: "Roll out on Monday",
          summaryText: "Staging first.",
        });

        const page = yield* loadViewConversations({ connectionId, key, request: HEAD, limit: 10 });
        const [summary] = page.items;
        const preview = JSON.stringify(summary?.preview);

        expect(summary?.decision).toMatchObject({
          title: "Roll out on Monday",
          summary: "Staging first.",
        });
        expect(summary?.decision?.url).toBe(
          `${connectConversationUrl({ shareUrl, connectionId, key, postId: post.id })}#decision`,
        );
        expect(Array.map(summary?.participants ?? [], ({ id }) => id)).toStrictEqual([
          BRUNO_MEMBER_ID,
          externalActorId,
        ]);
        expect(preview).toContain("a conversation");
        expect(preview).toContain("Rollout step 1.");
        expect(preview).not.toContain("Rollout step 40.");
        expect(preview).not.toContain(privatePost.id);
        expect(preview).not.toContain("Acquisition shortlist");
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("serves member avatars through the session-free avatar route", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, linkNonce, externalActorId } = yield* seedConnection;

      yield* db.user.update({ where: { id: BRUNO_USER_ID }, data: { image: "avatars/bruno.png" } });

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Faces",
        createdAt: minutesAfterBase(0),
      });

      yield* seedReply({
        postId: post.id,
        authorId: externalActorId,
        createdAt: minutesAfterBase(1),
        text: "Hello",
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const replies = yield* loadViewReplies({
        connectionId,
        key,
        postId: post.id,
        request: HEAD,
        limit: 10,
      });
      const circle = yield* loadViewCircle({ connectionId, key });
      const brunoAvatar = `/connect/avatar/${BRUNO_MEMBER_ID}/${deriveAvatarKey({
        nonce: linkNonce,
        actorId: BRUNO_MEMBER_ID,
      })}`;

      expect(conversation.author.avatarUrl).toBe(brunoAvatar);
      expect(replies.items[0]).toMatchObject({
        author: { avatarUrl: "https://avatars.slack-edge.com/aaron.png" },
      });
      expect(circle.members).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: BRUNO_MEMBER_ID, avatarUrl: brunoAvatar }),
        ]),
      );
      expect(JSON.stringify([conversation, replies, circle])).not.toContain("avatars/bruno.png");
      expect(JSON.stringify([conversation, replies, circle])).not.toContain(linkNonce);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns the circle banner and a trimmed description for the header", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key } = yield* seedConnection;

      yield* db.team.update({
        where: { id: teamId },
        data: { image: "banners/launch.png", description: "  Where we plan launches.  " },
      });

      const circle = yield* loadViewCircle({ connectionId, key });

      expect(circle.circleDescription).toBe("Where we plan launches.");
      expect(circle.bannerUrl).toContain("banners/launch.png");
      expect(circle.bannerSeed).toBe(`launch-${teamId}`);
    }).pipe(Effect.provide(TestLayer)),
  );
});
