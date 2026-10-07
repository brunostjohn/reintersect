import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database/seedIds";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import {
  CIRCLE_AGENT_ACTOR_ID,
  CONNECT_VIEW_REACTION_NAME_LIMIT,
  connectConversationPath,
  connectConversationUrl,
  connectReplyPath,
  connectViewMentionKey,
  connectViewQuoteKey,
  connectViewReferenceKey,
  videoMomentSearch,
} from "@reintersect/effect/schema";
import { deriveAvatarKey, deriveViewAssetKey, shareUrl } from "@reintersect/effect/utils";
import { Array, DateTime, Effect, Layer } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedHostCircle } from "./testFixtures";
import { loadViewConversation } from "./view";
import { loadViewCircle } from "./viewCircle";
import { loadViewConversations } from "./viewIndex";
import { loadViewReplies } from "./viewReplies";
import {
  minutesAfterBase,
  type SeedReplyOptions,
  seedAgentActor,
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

const UNSHARED_QUOTE_TEXT = "A quote from a conversation that is not shared here";

const FABIA_NAME = "Fabia Becaus";

type Marks = ReadonlyArray<{ readonly type: string; readonly attrs?: object }>;

const text = (value: string, marks?: Marks) =>
  marks === undefined ? { type: "text", text: value } : { type: "text", text: value, marks };

const paragraph = (...content: ReadonlyArray<object>) => ({
  type: "paragraph",
  content: [...content],
});

const documentOf = (...content: ReadonlyArray<object>) => ({ type: "doc", content: [...content] });

const mention = (itemType: string, id: string, label: string) => ({
  type: "mention",
  attrs: { itemType, id, text: label, emoji: null, contextLabel: null },
});

const quote = (source: object, excerpt: string) => ({
  type: "quote",
  attrs: { source, anchor: { exact: excerpt, prefix: "", suffix: "", start: 0 } },
  content: [paragraph(text(excerpt))],
});

const imageNode = (id: string) => ({ type: "image", attrs: { id, src: id, title: null } });

const fileNode = (id: string, preview: string) => ({
  type: "file",
  attrs: { id, title: "brief.pdf", preview },
});

const videoNode = (id: string) => ({
  type: "video",
  attrs: {
    id,
    title: "demo.mp4",
    size: 4096,
    type: "video/mp4",
    durationMs: 42_000,
    aspectRatio: "16:9",
  },
});

const customEmojiNode = (id: string, name: string) => ({
  type: "customEmoji",
  attrs: { id, name },
});

interface LocateFileOptions {
  readonly fileId: string;
  readonly location: "Post" | "Comment";
  readonly locationId: string;
}

const locateFile = ({ fileId, location, locationId }: LocateFileOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.update({
      where: { id: fileId },
      data: { uploadLocation: location, locationId },
    }),
  );

const fabiaTeamMember = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.findFirstOrThrow({ where: { teamId, memberId: FABIA_MEMBER_ID } }),
  );

const memberOf = <A extends { readonly id: string }>(members: ReadonlyArray<A>, id: string) =>
  Array.findFirst(members, (member) => member.id === id).pipe(Effect.orDie);

interface AssetPathOptions {
  readonly connectionId: string;
  readonly linkNonce: string;
  readonly fileId: string;
}

const assetPath = ({ connectionId, linkNonce, fileId }: AssetPathOptions) =>
  `/connect/asset/${connectionId}/${deriveViewAssetKey({ nonce: linkNonce, fileId })}/${fileId}`;

interface AvatarPathOptions {
  readonly linkNonce: string;
  readonly actorId: string;
}

const avatarPath = ({ linkNonce, actorId }: AvatarPathOptions) =>
  `/connect/avatar/${actorId}/${deriveAvatarKey({ nonce: linkNonce, actorId })}`;

describe("connect read-only view resources", () => {
  it.effect("fills keyed file and video resources for the files a page references", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, linkNonce } = yield* seedConnection;

      const image = yield* createFileUpload({
        fileName: "chart.png",
        mimeType: "image/png",
        fileSize: 2048,
        width: 2000,
        height: 1000,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const video = yield* createFileUpload({
        fileName: "demo.mp4",
        mimeType: "video/mp4",
        bucket: "mux",
        width: 1280,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const brief = yield* createFileUpload({ fileName: "brief.pdf" });
      const secret = yield* createFileUpload({ fileName: "secret.png", mimeType: "image/png" });
      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
        content: documentOf(imageNode(secret.id)),
      });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Demo",
        createdAt: minutesAfterBase(1),
        content: documentOf(imageNode(image.id), videoNode(video.id), imageNode(secret.id)),
      });
      const reply = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Brief",
        content: documentOf(fileNode(brief.id, "Launch brief")),
      });

      yield* locateFile({ fileId: image.id, location: "Post", locationId: post.id });
      yield* locateFile({ fileId: video.id, location: "Post", locationId: post.id });
      yield* locateFile({ fileId: brief.id, location: "Comment", locationId: reply.id });
      yield* locateFile({ fileId: secret.id, location: "Post", locationId: privatePost.id });
      yield* db.videoAsset.create({
        data: {
          fileUploadId: video.id,
          orgId: REINTERSECT_ORG_ID,
          playbackId: "pb_demo",
          status: "Ready",
          durationMs: 42_000,
          aspectRatio: "16:9",
        },
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const replies = yield* loadViewReplies({
        connectionId,
        key,
        postId: post.id,
        request: HEAD,
        limit: 10,
      });
      const imageBase = assetPath({ connectionId, linkNonce, fileId: image.id });
      const videoBase = assetPath({ connectionId, linkNonce, fileId: video.id });
      const briefBase = assetPath({ connectionId, linkNonce, fileId: brief.id });

      expect(conversation.fileIds).toStrictEqual([image.id, video.id]);
      expect(Object.keys(conversation.resources.files).sort()).toStrictEqual(
        [image.id, video.id].sort(),
      );
      expect(conversation.resources.files[image.id]).toMatchObject({
        kind: "image",
        name: "chart.png",
        mimeType: "image/png",
        size: 2048,
        width: 2000,
        height: 1000,
        url: imageBase,
      });
      expect(conversation.resources.files[image.id]?.variants).toContainEqual({
        width: 320,
        format: "avif",
        url: `${imageBase}?w=320&f=avif`,
      });
      expect(conversation.resources.files[video.id]).toMatchObject({
        kind: "video",
        url: `${videoBase}?download=1`,
        thumbnailUrl: `${videoBase}?w=320&f=webp`,
      });
      expect(conversation.resources.videos).toStrictEqual({
        [video.id]: {
          status: "Ready",
          playbackId: "pb_demo",
          tokens: {
            playback: "token:video:pb_demo",
            thumbnail: "token:thumbnail:pb_demo",
            storyboard: "token:storyboard:pb_demo",
          },
          expiresAt: expect.any(Number),
          posterUrl: `${videoBase}?w=1280&f=webp`,
          aspectRatio: "16:9",
          durationMs: 42_000,
          viewerPath: connectConversationPath({ connectionId, key, postId: post.id }),
        },
      });
      expect(replies.items).toMatchObject([{ kind: "reply", fileIds: [brief.id] }]);
      expect(replies.resources.files[brief.id]).toMatchObject({
        kind: "file",
        url: briefBase,
        preview: "Launch brief",
        thumbnailUrl: `${briefBase}?w=320&f=webp`,
      });
      expect(JSON.stringify([conversation, replies])).not.toContain(linkNonce);
      expect(JSON.stringify([conversation, replies])).not.toContain(secret.objectUrl);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps shareable mentions, quotes and references as nodes and resolves them", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, linkNonce } = yield* seedConnection;

      yield* db.user.update({ where: { id: FABIA_USER_ID }, data: { image: "avatars/fabia.png" } });
      yield* db.user.update({
        where: { id: AUSTIN_USER_ID },
        data: { image: "avatars/austin.png" },
      });

      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
      });
      const shared = yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(1),
      });
      const sharedReply = yield* seedReply({
        postId: shared.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Ship it",
      });
      const demo = yield* createFileUpload({
        fileName: "demo.mp4",
        mimeType: "video/mp4",
        bucket: "mux",
      });
      const board = yield* createFileUpload({
        fileName: "board.mp4",
        mimeType: "video/mp4",
        bucket: "mux",
      });
      const demoReply = yield* seedReply({
        postId: shared.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Demo",
        content: documentOf(videoNode(demo.id)),
      });
      const internalReply = yield* seedReply({
        postId: shared.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(4),
        text: "Board",
        internal: true,
        content: documentOf(videoNode(board.id)),
      });

      yield* locateFile({ fileId: demo.id, location: "Comment", locationId: demoReply.id });
      yield* locateFile({ fileId: board.id, location: "Comment", locationId: internalReply.id });

      const githubReference = {
        type: "externalReference",
        attrs: {
          provider: "github",
          identifier: "acme/repo#123",
          url: "https://github.com/acme/repo/pull/123",
          title: "Cap the memory window",
        },
      };
      const sharedReference = {
        type: "externalReference",
        attrs: {
          provider: "reintersect",
          identifier: `post:${shared.id}`,
          url: `https://app.reintersect.com/circles/launch/conversation/${shared.id}`,
          title: "Launch plan",
        },
      };
      const privateReference = {
        type: "externalReference",
        attrs: {
          provider: "reintersect",
          identifier: `post:${privatePost.id}`,
          url: `https://app.reintersect.com/circles/secret/conversation/${privatePost.id}`,
          title: "Acquisition shortlist",
        },
      };
      const replyQuote = quote({ kind: "reply", id: sharedReply.id }, "Ship it");
      const demoQuote = quote({ kind: "video", id: demo.id, timeMs: 5000, label: "Demo" }, "Look");
      const boardQuote = quote(
        { kind: "video", id: board.id, timeMs: 1000, label: "Board" },
        "Board numbers",
      );
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Weekly sync",
        createdAt: minutesAfterBase(5),
        content: documentOf(
          paragraph(
            mention("person", FABIA_MEMBER_ID, "Fabia"),
            mention("person", AUSTIN_MEMBER_ID, "Austin"),
            mention("post", shared.id, "Launch plan"),
            mention("post", privatePost.id, "Acquisition shortlist"),
            mention("circle", teamId, "Launch partners"),
            githubReference,
            sharedReference,
            privateReference,
          ),
          replyQuote,
          demoQuote,
          boardQuote,
        ),
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const circle = yield* loadViewCircle({ connectionId, key });
      const fabia = yield* memberOf(circle.members, FABIA_MEMBER_ID);
      const bruno = yield* memberOf(circle.members, BRUNO_MEMBER_ID);
      const sharedPath = connectConversationPath({ connectionId, key, postId: shared.id });
      const sharedUrl = connectConversationUrl({ shareUrl, connectionId, key, postId: shared.id });
      const serialized = JSON.stringify(conversation);

      expect(conversation.content).toStrictEqual(
        documentOf(
          paragraph(
            mention("person", FABIA_MEMBER_ID, "Fabia"),
            mention("person", AUSTIN_MEMBER_ID, "Austin"),
            mention("post", shared.id, "Launch plan"),
            text("a conversation"),
            mention("circle", teamId, "Launch partners"),
            githubReference,
            { ...sharedReference, attrs: { ...sharedReference.attrs, url: sharedUrl } },
            text("a conversation"),
          ),
          replyQuote,
          demoQuote,
          { type: "blockquote", content: [paragraph(text(UNSHARED_QUOTE_TEXT))] },
        ),
      );
      expect(conversation.resources.mentions).toStrictEqual({
        [connectViewMentionKey({ itemType: "person", id: FABIA_MEMBER_ID })]: {
          kind: "person",
          name: fabia.name,
          avatarUrl: avatarPath({ linkNonce, actorId: FABIA_MEMBER_ID }),
        },
        [connectViewMentionKey({ itemType: "person", id: AUSTIN_MEMBER_ID })]: {
          kind: "person",
          name: expect.any(String),
          avatarUrl: null,
        },
        [connectViewMentionKey({ itemType: "post", id: shared.id })]: {
          kind: "post",
          title: "Launch plan",
          viewerPath: sharedPath,
          author: fabia,
          replyCount: 2,
          createdAt: DateTime.unsafeMake(minutesAfterBase(1)),
        },
        [connectViewMentionKey({ itemType: "circle", id: teamId })]: {
          kind: "circle",
          name: "Launch partners",
        },
      });
      expect(conversation.resources.quotes).toStrictEqual({
        [connectViewQuoteKey({ kind: "reply", id: sharedReply.id })]: {
          visible: true,
          authorName: fabia.name,
          authorAvatarUrl: fabia.avatarUrl,
          viewerPath: connectReplyPath({
            connectionId,
            key,
            postId: shared.id,
            replyId: sharedReply.id,
          }),
          sourceKind: "reply",
          content: documentOf(paragraph(text("Ship it"))),
          createdAt: DateTime.unsafeMake(minutesAfterBase(2)),
          editedAt: null,
        },
        [connectViewQuoteKey({ kind: "video", id: demo.id, timeMs: 5000 })]: {
          visible: true,
          authorName: bruno.name,
          authorAvatarUrl: bruno.avatarUrl,
          viewerPath: connectReplyPath({
            connectionId,
            key,
            postId: shared.id,
            replyId: demoReply.id,
            search: videoMomentSearch({ fileUploadId: demo.id, timeMs: 5000 }),
          }),
          sourceKind: "video",
          content: null,
          createdAt: null,
          editedAt: null,
        },
      });
      expect(conversation.resources.references).toStrictEqual({
        [connectViewReferenceKey({ provider: "github", identifier: "acme/repo#123" })]: {
          provider: "github",
          kind: "pull_request",
          title: "Cap the memory window",
          url: "https://github.com/acme/repo/pull/123",
          identifier: "acme/repo#123",
        },
      });
      expect(serialized).not.toContain("circles/launch");
      expect(serialized).not.toContain(privatePost.id);
      expect(serialized).not.toContain("Acquisition shortlist");
      expect(serialized).not.toContain(board.id);
      expect(serialized).not.toContain("Board numbers");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("sends a shared quote's text as the viewer shows it and hides the rest", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
      });
      const shared = yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(1),
      });
      const quoted = yield* seedReply({
        postId: shared.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Ship it",
        content: documentOf(
          paragraph(
            text("Ship it after "),
            mention("post", privatePost.id, "Acquisition shortlist"),
          ),
        ),
      });
      const internal = yield* seedReply({
        postId: shared.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Board numbers",
        internal: true,
      });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Weekly sync",
        createdAt: minutesAfterBase(4),
        content: documentOf(
          quote({ kind: "reply", id: quoted.id }, "Ship it"),
          quote({ kind: "reply", id: internal.id }, "Board numbers"),
        ),
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });

      expect(
        conversation.resources.quotes[connectViewQuoteKey({ kind: "reply", id: quoted.id })],
      ).toMatchObject({
        visible: true,
        sourceKind: "reply",
        content: documentOf(paragraph(text("Ship it after "), text("a conversation"))),
        createdAt: DateTime.unsafeMake(minutesAfterBase(2)),
        editedAt: null,
      });
      expect(
        conversation.resources.quotes[connectViewQuoteKey({ kind: "reply", id: internal.id })],
      ).toBeUndefined();
      expect(JSON.stringify(conversation)).not.toContain("Board numbers");
      expect(JSON.stringify(conversation.resources.quotes)).not.toContain("Acquisition shortlist");
      expect(JSON.stringify(conversation.resources.quotes)).not.toContain(privatePost.id);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("counts only the replies the link shows on a mentioned post's hover card", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, linkNonce } = yield* seedConnection;

      yield* seedAgentActor;
      yield* db.user.update({ where: { id: FABIA_USER_ID }, data: { image: "avatars/fabia.png" } });

      const mentioned = yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Rollout plan",
        createdAt: minutesAfterBase(0),
      });
      const seed = (options: Omit<SeedReplyOptions, "postId">) =>
        seedReply({ postId: mentioned.id, ...options });

      yield* seed({ authorId: BRUNO_MEMBER_ID, createdAt: minutesAfterBase(1), text: "Shared" });

      const internal = yield* seed({
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(2),
        text: "Internal",
        internal: true,
      });

      yield* seed({
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(3),
        text: "Under internal",
        parent: internal,
      });
      yield* seed({
        authorId: CIRCLE_AGENT_ACTOR_ID,
        createdAt: minutesAfterBase(4),
        text: "Agent summary",
      });

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Weekly sync",
        createdAt: minutesAfterBase(5),
        content: documentOf(paragraph(mention("post", mentioned.id, "Rollout plan"))),
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });

      expect(
        conversation.resources.mentions[
          connectViewMentionKey({ itemType: "post", id: mentioned.id })
        ],
      ).toMatchObject({
        kind: "post",
        replyCount: 1,
        createdAt: DateTime.unsafeMake(minutesAfterBase(0)),
        author: {
          id: FABIA_MEMBER_ID,
          avatarUrl: avatarPath({ linkNonce, actorId: FABIA_MEMBER_ID }),
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows a mentioned person from the connected channel with their face", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key, externalActorId } = yield* seedConnection;
      const elsewhere = yield* seedConnection;

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Weekly sync",
        createdAt: minutesAfterBase(0),
        content: documentOf(
          paragraph(
            mention("person", externalActorId, "Aaron"),
            mention("person", elsewhere.externalActorId, "Aaron"),
          ),
        ),
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });

      expect(conversation.resources.mentions).toStrictEqual({
        [connectViewMentionKey({ itemType: "person", id: externalActorId })]: {
          kind: "person",
          name: "Aaron",
          avatarUrl: "https://avatars.slack-edge.com/aaron.png",
        },
        [connectViewMentionKey({ itemType: "person", id: elsewhere.externalActorId })]: {
          kind: "hidden",
          label: "@Aaron",
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("lists custom emoji from bodies, titles and reactions of the host workspace", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key } = yield* seedConnection;

      const [party, rocket, reacted, foreign] = yield* Effect.forEach(
        [
          {
            organizationId: REINTERSECT_ORG_ID,
            name: "party_parrot",
            imageTransformedAt: new Date(0),
          },
          { organizationId: REINTERSECT_ORG_ID, name: "rocket_ship", imageTransformedAt: null },
          { organizationId: REINTERSECT_ORG_ID, name: "thumbs_ok", imageTransformedAt: null },
          { organizationId: SANDBOX_ORG_ID, name: "sandbox_only", imageTransformedAt: null },
        ],
        (emoji) =>
          db.customEmoji.create({
            data: { ...emoji, activeName: emoji.name, image: `emoji/${emoji.name}.png` },
          }),
      );
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch",
        createdAt: minutesAfterBase(0),
        content: documentOf(
          paragraph(
            customEmojiNode(party.id, "party_parrot"),
            customEmojiNode(foreign.id, "sandbox_only"),
          ),
        ),
      });
      const { id: createdByTeamMemberId } = yield* fabiaTeamMember(teamId);

      yield* db.teamMessageBoardPost.update({
        where: { id: post.id },
        data: {
          title: documentOf(paragraph(text("Launch "), customEmojiNode(rocket.id, "rocket_ship"))),
        },
      });
      yield* db.teamMessageBoardPostReaction.create({
        data: { postId: post.id, createdByTeamMemberId, emoji: `custom:${reacted.id}` },
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const apollo = "https://apollo.cdn.reintersect.com";

      expect(conversation.reactions).toStrictEqual([
        { emoji: `custom:${reacted.id}`, count: 1, names: [FABIA_NAME] },
      ]);
      expect(conversation.resources.customEmoji).toStrictEqual({
        [party.id]: {
          name: "party_parrot",
          src: `${apollo}/emoji/party_parrot.png`,
          srcset: Array.join(
            Array.map(
              [32, 64, 128],
              (width) => `${apollo}/emoji/party_parrot.png__v/w${width}.webp ${width}w`,
            ),
            ", ",
          ),
          deletedAt: null,
        },
        [rocket.id]: {
          name: "rocket_ship",
          src: `${apollo}/emoji/rocket_ship.png`,
          srcset: "",
          deletedAt: null,
        },
        [reacted.id]: {
          name: "thumbs_ok",
          src: `${apollo}/emoji/thumbs_ok.png`,
          srcset: "",
          deletedAt: null,
        },
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("counts each reactor once per emoji and groups anchored ones as text reactions", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key } = yield* seedConnection;

      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Ship it on Friday",
        createdAt: minutesAfterBase(0),
      });
      const reply = yield* seedReply({
        postId: post.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Looks good",
      });
      const { id: createdByTeamMemberId } = yield* fabiaTeamMember(teamId);
      const shipIt = { exact: "Ship it", prefix: "", suffix: " on Friday", start: 0 };
      const friday = { exact: "Friday", prefix: "Ship it on ", suffix: "", start: 11 };
      const looks = { exact: "Looks", prefix: "", suffix: " good", start: 0 };

      yield* db.teamMessageBoardPostReaction.createMany({
        data: [
          { postId: post.id, createdByTeamMemberId, emoji: "🚀", createdAt: minutesAfterBase(2) },
          {
            postId: post.id,
            createdByTeamMemberId,
            emoji: "🚀",
            anchor: shipIt,
            createdAt: minutesAfterBase(3),
          },
          {
            postId: post.id,
            createdByTeamMemberId,
            emoji: "👀",
            anchor: shipIt,
            createdAt: minutesAfterBase(4),
          },
          {
            postId: post.id,
            createdByTeamMemberId,
            emoji: "🔥",
            anchor: friday,
            createdAt: minutesAfterBase(5),
          },
        ],
      });
      yield* db.teamMessageBoardPostCommentReaction.createMany({
        data: [
          {
            commentId: reply.id,
            createdByTeamMemberId,
            emoji: "👍",
            createdAt: minutesAfterBase(6),
          },
          {
            commentId: reply.id,
            createdByTeamMemberId,
            emoji: "👍",
            createdAt: minutesAfterBase(7),
          },
          {
            commentId: reply.id,
            createdByTeamMemberId,
            emoji: "👍",
            anchor: looks,
            createdAt: minutesAfterBase(8),
          },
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
      const index = yield* loadViewConversations({ connectionId, key, request: HEAD, limit: 10 });
      const fabiaReacted = (emoji: string) => ({ emoji, count: 1, names: [FABIA_NAME] });
      const postGroups = [
        {
          key: "0:Ship it",
          anchor: shipIt,
          reactions: [fabiaReacted("🚀"), fabiaReacted("👀")],
        },
        { key: "11:Friday", anchor: friday, reactions: [fabiaReacted("🔥")] },
      ];

      expect(conversation.reactions).toStrictEqual([fabiaReacted("🚀")]);
      expect(conversation.resources.textReactions).toStrictEqual({ [post.id]: postGroups });
      expect(index.items[0]?.reactions).toStrictEqual([fabiaReacted("🚀")]);
      expect(index.resources.textReactions).toStrictEqual({ [post.id]: postGroups });
      expect(replies.items).toMatchObject([{ kind: "reply", reactions: [fabiaReacted("👍")] }]);
      expect(replies.resources.textReactions).toStrictEqual({
        [reply.id]: [{ key: "0:Looks", anchor: looks, reactions: [fabiaReacted("👍")] }],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "names who reacted up to the limit and leaves out the circle agent, like Slack does",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { teamId, connectionId, key, slackPeerId, externalActorId } = yield* seedConnection;

        yield* seedAgentActor;

        const post = yield* seedPost({
          teamId,
          authorId: BRUNO_MEMBER_ID,
          title: "Launch",
          createdAt: minutesAfterBase(0),
        });
        const { id: createdByTeamMemberId } = yield* fabiaTeamMember(teamId);
        const crowd = yield* Effect.forEach(
          Array.range(1, CONNECT_VIEW_REACTION_NAME_LIMIT + 2),
          (index) =>
            db.actor.create({
              data: {
                kind: "external",
                displayName: `Guest ${index}`,
                sourcePeerId: slackPeerId,
                externalUserId: `U_GUEST_${index}`,
                externalWorkspaceName: "Rocicorp",
              },
            }),
        );

        yield* db.teamMessageBoardPostReaction.createMany({
          data: [
            {
              postId: post.id,
              actorId: externalActorId,
              emoji: "🎉",
              createdAt: minutesAfterBase(1),
            },
            { postId: post.id, createdByTeamMemberId, emoji: "🎉", createdAt: minutesAfterBase(2) },
            {
              postId: post.id,
              actorId: CIRCLE_AGENT_ACTOR_ID,
              emoji: "🎉",
              createdAt: minutesAfterBase(3),
            },
            ...Array.map(crowd, ({ id }, index) => ({
              postId: post.id,
              actorId: id,
              emoji: "👀",
              createdAt: minutesAfterBase(4 + index),
            })),
          ],
        });

        const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });

        expect(conversation.reactions).toStrictEqual([
          { emoji: "🎉", count: 2, names: ["Aaron · Rocicorp", FABIA_NAME] },
          {
            emoji: "👀",
            count: CONNECT_VIEW_REACTION_NAME_LIMIT + 2,
            names: Array.map(
              Array.range(1, CONNECT_VIEW_REACTION_NAME_LIMIT),
              (index) => `Guest ${index} · Rocicorp`,
            ),
          },
        ]);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns the decision document without provenance, with its status and owners", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key } = yield* seedConnection;

      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(0),
      });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch day",
        createdAt: minutesAfterBase(1),
      });
      const decisionId = yield* seedCrossableDecision({
        postId: post.id,
        titleText: "Ship on Friday",
      });

      yield* db.teamMessageBoardPostDecision.update({
        where: { id: decisionId },
        data: {
          document: documentOf(
            paragraph(
              text("Ship it", [
                { type: "bold" },
                {
                  type: "provenance",
                  attrs: { sources: [{ kind: "post", ref: privatePost.id, quote: "secret" }] },
                },
              ]),
              mention("post", privatePost.id, "Acquisition shortlist"),
            ),
          ),
        },
      });
      yield* db.teamMessageBoardPostDecisionParticipant.createMany({
        data: [
          { decisionId, memberId: FABIA_MEMBER_ID, role: "action_owner", rank: 0 },
          { decisionId, memberId: BRUNO_MEMBER_ID, role: "contributor", rank: 1 },
        ],
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const circle = yield* loadViewCircle({ connectionId, key });
      const fabia = yield* memberOf(circle.members, FABIA_MEMBER_ID);

      expect(conversation.resources.decisions).toStrictEqual({
        [decisionId]: {
          document: documentOf(
            paragraph(text("Ship it", [{ type: "bold" }]), text("a conversation")),
          ),
          title: "Ship on Friday",
          status: "current",
          decidedAt: expect.anything(),
          owners: [fabia],
        },
      });
      expect(JSON.stringify(conversation)).not.toContain(privatePost.id);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns the Slack origin channel and never the stored Slack reaction counts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, slackPeerId } = yield* seedConnection;

      const host = yield* db.teamConnectionPeer.findFirstOrThrow({
        where: { connectionId, role: "host" },
      });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "From Slack",
        createdAt: minutesAfterBase(0),
      });
      const object = yield* db.connectObject.create({
        data: {
          connectionId,
          originPeerId: slackPeerId,
          kind: "post",
          originRowId: "1790000000.000100",
        },
      });

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { chatChannelName: "launch-partners" },
      });
      yield* db.connectReplica.create({
        data: {
          objectId: object.id,
          peerId: host.id,
          postId: post.id,
        },
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });

      expect(conversation.resources.slack).toStrictEqual({
        [post.id]: { originChannelName: "launch-partners" },
      });
      expect(conversation.resources.chat).toStrictEqual({
        [post.id]: { provider: "slack", originChannelName: "launch-partners" },
      });
      expect(conversation.reactions).toStrictEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("returns a Discord origin channel under chat only", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, slackPeerId } = yield* seedConnection;

      const host = yield* db.teamConnectionPeer.findFirstOrThrow({
        where: { connectionId, role: "host" },
      });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "From Discord",
        createdAt: minutesAfterBase(0),
      });
      const object = yield* db.connectObject.create({
        data: { connectionId, originPeerId: slackPeerId, kind: "post", originRowId: "1300000001" },
      });

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { kind: "discord", chatChannelName: "launch" },
      });
      yield* db.connectReplica.create({
        data: { objectId: object.id, peerId: host.id, postId: post.id },
      });

      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });

      expect(conversation.resources.slack).toStrictEqual({});
      expect(conversation.resources.chat).toStrictEqual({
        [post.id]: { provider: "discord", originChannelName: "launch" },
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});
