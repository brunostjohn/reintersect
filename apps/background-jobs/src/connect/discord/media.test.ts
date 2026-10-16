import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { DiscordApi, LinkFetcher } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import {
  DiscordEmulator,
  DiscordEmulatorTestLayer,
} from "@reintersect/effect/test/discordEmulator";
import {
  documentNode,
  paragraphNode,
  textDocument,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { createOriginUpload, imageNode, videoNode } from "#connect/copies/testFixtures";
import { DiscordApplier } from "#connect/discord/applier";
import {
  appendSourceReply,
  applyDiscord,
  CONNECTION_ID,
  createSourcePost,
  DISCORD_PEER_ID,
  DISCORD_TEST_NOW,
  DiscordEncryptionTestLayer,
  deliverToDiscord,
  deliveryFor,
  discordReplicaFor,
  HOST_PEER_ID,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import { ApplyOutcome, ConnectApplyRetryableError } from "#connect/types";

const IMAGE_BYTES = Buffer.from("native-image-bytes");
const REPLACEMENT_BYTES = Buffer.from("replacement-image");

const MESSAGE_STAND_IN = "A message that only shows in Reintersect.";

const fileIdOf = (url: string) => new URL(url).pathname.split("/").at(-1) ?? "";

const bytesFor = (fileId: string) => {
  if (fileId.includes("different")) return Buffer.alloc(IMAGE_BYTES.byteLength, 7);
  if (fileId.includes("replacement")) return REPLACEMENT_BYTES;

  return IMAGE_BYTES;
};

const mediaHttpClientLayer = (
  failedFileIds: ReadonlyArray<string> = [],
  unavailableFileIds: ReadonlyArray<string> = [],
) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      const fileId = fileIdOf(request.url);
      const failed = failedFileIds.some((id) => fileId === id);
      const unavailable = unavailableFileIds.some((id) => fileId === id);
      const data = bytesFor(fileId);
      if (fileId.includes("video")) return Effect.dieMessage("Video must remain a link");

      const contentType = request.url.endsWith(".gif") ? "image/gif" : "image/png";
      const response = () => {
        if (unavailable) return new Response(null, { status: 503 });
        if (failed) return new Response(null, { status: 404 });

        return new Response(data, {
          status: 200,
          headers: { "content-type": contentType },
        });
      };

      return Effect.succeed(HttpClientResponse.fromWeb(request, response()));
    }),
  );

const discordMediaDeliveryLayer = (
  failedFileIds: ReadonlyArray<string> = [],
  unavailableFileIds: ReadonlyArray<string> = [],
) =>
  DiscordApplier.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        DiscordEmulatorTestLayer,
        DiscordEncryptionTestLayer,
        LinkFetcher.Default.pipe(
          Layer.provideMerge(mediaHttpClientLayer(failedFileIds, unavailableFileIds)),
        ),
      ),
    ),
    Layer.provideMerge(CircleTimelineWriter.DefaultWithoutDependencies),
    Layer.provideMerge(createAllDbsLayer({ seed: true })),
  );

const mediaReply = (postId: string, content: ReturnType<typeof documentNode>) =>
  appendSourceReply({ postId, text: "", content });

const discordThreadId = (replica: {
  readonly chatMessageId: string | null;
  readonly chatThreadId: string | null;
}) => replica.chatThreadId ?? replica.chatMessageId ?? "";

const pendingReplyMirror = ({
  commentId,
  rootObjectId,
  parentObjectId,
}: {
  readonly commentId: string;
  readonly rootObjectId: string;
  readonly parentObjectId: string | null;
}) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const object = yield* db.connectObject.create({
      data: {
        connectionId: CONNECTION_ID,
        originPeerId: HOST_PEER_ID,
        originRowId: commentId,
        kind: "reply",
        rootObjectId,
        parentObjectId,
      },
      select: { id: true },
    });

    yield* db.connectReplica.createMany({
      data: [
        { objectId: object.id, peerId: HOST_PEER_ID, commentId },
        { objectId: object.id, peerId: DISCORD_PEER_ID },
      ],
    });

    return object;
  });

describe("Discord media delivery", () => {
  it.effect("finishes a media edit and thread rename when the analytics lookup fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { bot, channel } = yield* setupDiscordConnection("ideas");
      yield* emulator.setOverwrites({
        channelId: channel.id,
        overwrites: [
          { id: bot.userId, type: "member", allow: DiscordApi.PermissionFlagsBits.ManageThreads },
        ],
      });
      const source = yield* createSourcePost({
        text: "",
        content: documentNode([imageNode("analytics-image", "Diagram")]),
      });
      yield* createOriginUpload({
        id: "analytics-image",
        kind: "image",
        location: { uploadLocation: "Post", locationId: source.postId },
      });
      yield* deliverToDiscord(source.postId, "insert");
      yield* db.teamMessageBoardPost.update({
        where: { id: source.postId },
        data: { title: textDocument("Renamed plan") },
      });

      const lookup = vi.spyOn(db.member, "findUnique").mockReturnValueOnce(
        Effect.fail(
          new PrismaConnectionError({
            cause: new Prisma.PrismaClientKnownRequestError("Connection unavailable", {
              code: "P2024",
              clientVersion: "7",
            }),
            operation: "findUnique",
            model: "Member",
          }),
        ),
      );
      const outcome = yield* deliverToDiscord(source.postId, "update").pipe(
        Effect.ensuring(Effect.sync(() => lookup.mockRestore())),
      );
      const { replica } = yield* discordReplicaFor(source.postId);
      const thread = yield* emulator.channel(discordThreadId(replica));

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(Option.map(thread, ({ name }) => name)).toEqual(Option.some("Renamed plan"));
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("uploads remote GIF bytes and replaces or removes them on edits", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const db = yield* PrismaService;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });
      yield* deliverToDiscord(source.postId, "insert");
      const reply = yield* mediaReply(
        source.postId,
        documentNode([
          { type: "image", attrs: { src: "https://93.184.216.34/dance.gif", alt: "Dance" } },
        ]),
      );
      yield* deliverToDiscord(reply.commentId, "insert");
      const root = yield* discordReplicaFor(source.postId);
      const initial = yield* emulator.webhookMessages(discordThreadId(root.replica));

      expect(initial[0]?.content).toBe("");
      expect(initial[0]?.attachments).toHaveLength(1);
      expect(initial[0]?.embeds).toEqual([]);
      expect(initial[0]?.attachments[0]?.contentType).toEqual(Option.some("image/gif"));
      expect(initial[0]?.flags).toBe(4);

      yield* db.teamMessageBoardPostComment.update({
        where: { id: reply.commentId },
        data: {
          content: documentNode([
            { type: "image", attrs: { src: "https://93.184.216.34/replacement.png" } },
          ]),
        },
      });
      yield* deliverToDiscord(reply.commentId, "update");
      const changed = yield* emulator.webhookMessages(discordThreadId(root.replica));
      expect(changed[0]?.attachments).toHaveLength(1);
      expect(changed[0]?.embeds).toEqual([]);
      expect(changed[0]?.attachments[0]?.filename).not.toBe(initial[0]?.attachments[0]?.filename);
      expect(changed[0]?.flags).toBe(4);
      expect(changed[0]?.content).toBe("");

      yield* db.teamMessageBoardPostComment.update({
        where: { id: reply.commentId },
        data: { content: textDocument("Removed") },
      });
      yield* deliverToDiscord(reply.commentId, "update");
      const removed = yield* emulator.webhookMessages(discordThreadId(root.replica));
      expect(removed[0]?.attachments).toEqual([]);
      expect(removed[0]?.content).toContain("Removed");
      expect(removed[0]?.embeds).toEqual([]);
      expect(removed[0]?.flags).toBe(4);

      yield* db.teamMessageBoardPostComment.update({
        where: { id: reply.commentId },
        data: {
          content: documentNode([
            { type: "image", attrs: { src: "https://93.184.216.34/again.gif" } },
          ]),
        },
      });
      yield* deliverToDiscord(reply.commentId, "update");
      const restored = yield* emulator.webhookMessages(discordThreadId(root.replica));
      expect(restored[0]?.embeds).toEqual([]);
      expect(restored[0]?.attachments).toHaveLength(1);
      expect(restored[0]?.flags).toBe(4);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("links a processing video without downloading or waiting for it", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const reply = yield* mediaReply(source.postId, documentNode([videoNode("pending-video")]));

      yield* createOriginUpload({
        id: "pending-video",
        kind: "video",
        videoStatus: "Preparing",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });

      expect(yield* deliverToDiscord(reply.commentId, "insert")).toEqual(ApplyOutcome.delivered());
      const root = yield* discordReplicaFor(source.postId);
      const messages = yield* emulator.webhookMessages(discordThreadId(root.replica));

      expect(messages).toHaveLength(1);
      expect(messages[0]?.content).toContain("walkthrough");
      expect(messages[0]?.content).toContain("/connect/discord-connection/");
      expect(messages[0]?.content).toContain("video=pending-video");
      expect(messages[0]?.attachments).toEqual([]);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("uploads native images and retains video links in a mixed message", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const posthog = yield* PosthogTest;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const reply = yield* mediaReply(
        source.postId,
        documentNode([imageNode("origin-image", "Diagram"), videoNode("origin-video")]),
      );

      yield* Effect.all([
        createOriginUpload({
          id: "origin-image",
          kind: "image",
          location: { uploadLocation: "Comment", locationId: reply.commentId },
        }),
        createOriginUpload({
          id: "origin-video",
          kind: "video",
          location: { uploadLocation: "Comment", locationId: reply.commentId },
        }),
      ]);

      const outcome = yield* deliverToDiscord(reply.commentId, "insert");
      const root = yield* discordReplicaFor(source.postId);
      const messages = yield* emulator.webhookMessages(discordThreadId(root.replica));
      const [uploaded] = messages;
      const mediaEvents = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_message_media_mirrored",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(uploaded?.content).toContain("walkthrough");
      expect(uploaded?.attachments).toMatchObject([
        {
          filename: `diagram-${createHash("sha256").update(IMAGE_BYTES).digest("hex").slice(0, 32)}.png`,
          contentType: Option.some("image/png"),
          size: IMAGE_BYTES.byteLength,
        },
      ]);
      expect(Array.map(mediaEvents, ({ properties }) => properties)).toMatchObject([
        { image_count: 1, operation: "insert", peer_kind: "discord" },
      ]);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("replaces and removes media when editing a mirrored reply", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const reply = yield* mediaReply(
        source.postId,
        documentNode([paragraphNode([textNode("Before")]), imageNode("initial-image", "Initial")]),
      );

      yield* createOriginUpload({
        id: "initial-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });
      yield* deliverToDiscord(reply.commentId, "insert");

      const initial = yield* discordReplicaFor(source.postId);
      const firstMessages = yield* emulator.webhookMessages(discordThreadId(initial.replica));
      const [firstReply] = firstMessages;

      yield* db.teamMessageBoardPostComment.update({
        where: { id: reply.commentId },
        data: {
          content: documentNode([
            paragraphNode([textNode("After")]),
            imageNode("replacement-image", "Replacement"),
          ]),
        },
      });
      yield* createOriginUpload({
        id: "replacement-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });

      const edit = yield* deliveryFor(reply.commentId, "update");
      const replaced = yield* applyDiscord(edit);
      const afterReplace = yield* emulator.webhookMessages(discordThreadId(initial.replica));

      expect(replaced).toEqual(ApplyOutcome.delivered());
      expect(afterReplace[0]?.content).toContain("After");
      expect(afterReplace[0]?.content).not.toContain("Before");
      expect(afterReplace[0]?.attachments).toMatchObject([
        {
          filename: `diagram-${createHash("sha256").update(REPLACEMENT_BYTES).digest("hex").slice(0, 32)}.png`,
          size: REPLACEMENT_BYTES.byteLength,
        },
      ]);

      yield* db.teamMessageBoardPostComment.update({
        where: { id: reply.commentId },
        data: { content: textDocument("Media removed") },
      });

      const remove = yield* deliveryFor(reply.commentId, "update");
      const removed = yield* applyDiscord(remove);
      const afterRemove = yield* emulator.webhookMessages(discordThreadId(initial.replica));

      expect(removed).toEqual(ApplyOutcome.delivered());
      expect(afterRemove[0]?.content).toContain("Media removed");
      expect(afterRemove[0]?.attachments).toEqual([]);
      expect(firstReply?.attachments).toHaveLength(1);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("keeps text when a media download fails", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const reply = yield* appendSourceReply({
        postId: source.postId,
        text: "",
        content: documentNode([
          paragraphNode([textNode("Text survives the failed download")]),
          imageNode("broken-image", "Broken image"),
        ]),
      });

      yield* createOriginUpload({
        id: "broken-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });

      const outcome = yield* deliverToDiscord(reply.commentId, "insert");
      const root = yield* discordReplicaFor(source.postId);
      const messages = yield* emulator.webhookMessages(discordThreadId(root.replica));

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(messages[0]?.content).toContain("Text survives the failed download");
      expect(messages[0]?.attachments).toEqual([]);
    }).pipe(Effect.provide(discordMediaDeliveryLayer(["broken-image"]))),
  );

  it.effect("sends a fileless stand-in when Discord refuses a media upload", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const posthog = yield* PosthogTest;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const reply = yield* appendSourceReply({
        postId: source.postId,
        text: "",
        content: documentNode([
          paragraphNode([textNode("Content the webhook will refuse")]),
          imageNode("refused-image", "Image"),
        ]),
      });

      yield* createOriginUpload({
        id: "refused-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });
      yield* emulator.failNext({ status: 400, code: 40_005, path: /\/webhooks\//u });

      const outcome = yield* deliverToDiscord(reply.commentId, "insert");
      const root = yield* discordReplicaFor(source.postId);
      const messages = yield* emulator.webhookMessages(discordThreadId(root.replica));
      const mediaEvents = Array.filter(
        yield* posthog.getCapturedEvents,
        ({ event }) => event === "connect_message_media_mirrored",
      );

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(messages[0]?.content).toContain(MESSAGE_STAND_IN);
      expect(messages[0]?.content).not.toContain("Content the webhook will refuse");
      expect(messages[0]?.attachments).toEqual([]);
      expect(mediaEvents).toEqual([]);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("preserves existing media when an edit cannot download replacement media", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const reply = yield* mediaReply(
        source.postId,
        documentNode([paragraphNode([textNode("Before")]), imageNode("initial-image", "Initial")]),
      );

      yield* createOriginUpload({
        id: "initial-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });
      yield* deliverToDiscord(reply.commentId, "insert");

      const root = yield* discordReplicaFor(source.postId);
      const threadId = discordThreadId(root.replica);
      const [before] = yield* emulator.webhookMessages(threadId);
      const beforeMirror = yield* discordReplicaFor(reply.commentId);

      yield* db.teamMessageBoardPostComment.update({
        where: { id: reply.commentId },
        data: {
          content: documentNode([
            paragraphNode([textNode("After")]),
            imageNode("unavailable-image", "Unavailable"),
          ]),
        },
      });
      yield* createOriginUpload({
        id: "unavailable-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });

      const edit = yield* deliveryFor(reply.commentId, "update");
      const failure = yield* Effect.flip(applyDiscord(edit));
      const [after] = yield* emulator.webhookMessages(threadId);
      const afterMirror = yield* discordReplicaFor(reply.commentId);

      expect(failure).toEqual(new ConnectApplyRetryableError({ code: "media_unavailable" }));
      expect(after?.id).toBe(before?.id);
      expect(after?.content).toBe(before?.content);
      expect(after?.attachments).toEqual(before?.attachments);
      expect(afterMirror.replica.contentHash).toBe(beforeMirror.replica.contentHash);
    }).pipe(Effect.provide(discordMediaDeliveryLayer([], ["unavailable-image"]))),
  );

  it.effect("recovers uploaded media with spaces and unsupported filename characters", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });
      yield* deliverToDiscord(source.postId, "insert");
      const reply = yield* mediaReply(
        source.postId,
        documentNode([imageNode("unsafe-name", "Diagram")]),
      );
      yield* createOriginUpload({
        id: "unsafe-name",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: reply.commentId },
      });
      yield* db.fileUpload.update({
        where: { id: "unsafe-name" },
        data: { fileName: "__ launch plan (final) 🎉.png" },
      });
      yield* deliverToDiscord(reply.commentId, "insert");
      const mirror = yield* discordReplicaFor(reply.commentId);
      const root = yield* discordReplicaFor(source.postId);
      const [before] = yield* emulator.webhookMessages(discordThreadId(root.replica));

      expect(before?.attachments[0]?.filename).toBe(
        `launch-plan-final-${createHash("sha256").update(IMAGE_BYTES).digest("hex").slice(0, 32)}.png`,
      );
      yield* db.connectReplica.update({
        where: { id: mirror.replica.id },
        data: { chatMessageId: null, contentHash: null },
      });
      const delivery = yield* deliveryFor(reply.commentId, "insert");
      yield* applyDiscord({ ...delivery, attemptStartedAt: new Date(DISCORD_TEST_NOW) });
      const messages = yield* emulator.webhookMessages(discordThreadId(root.replica));
      const recovered = yield* discordReplicaFor(reply.commentId);

      expect(messages).toHaveLength(1);
      expect(recovered.replica.chatMessageId).toBe(before?.id);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("does not adopt another identical media-only reply during recovery", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const earlier = yield* mediaReply(
        source.postId,
        documentNode([imageNode("earlier-image", "Diagram")]),
      );

      yield* createOriginUpload({
        id: "earlier-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: earlier.commentId },
      });
      yield* deliverToDiscord(earlier.commentId, "insert");

      const earlierMirror = yield* discordReplicaFor(earlier.commentId);
      const rootBeforeRecovery = yield* discordReplicaFor(source.postId);
      const [candidate] = yield* emulator.webhookMessages(
        discordThreadId(rootBeforeRecovery.replica),
      );
      const candidateId = Option.getOrThrow(Option.fromNullable(candidate?.id));

      const target = yield* mediaReply(
        source.postId,
        documentNode([imageNode("target-image", "Diagram")]),
      );

      yield* createOriginUpload({
        id: "target-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: target.commentId },
      });
      yield* pendingReplyMirror({
        commentId: target.commentId,
        rootObjectId: Option.getOrThrow(Option.fromNullable(earlierMirror.object.rootObjectId)),
        parentObjectId: earlierMirror.object.parentObjectId,
      });

      const delivery = yield* deliveryFor(target.commentId, "insert");
      const outcome = yield* applyDiscord({
        ...delivery,
        attemptStartedAt: new Date(DISCORD_TEST_NOW),
      });
      const root = yield* discordReplicaFor(source.postId);
      const messages = yield* emulator.webhookMessages(discordThreadId(root.replica));
      const targetMirror = yield* discordReplicaFor(target.commentId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(messages).toHaveLength(2);
      expect(messages[0]?.id).toBe(candidateId);
      expect(messages[0]?.attachments).toHaveLength(1);
      expect(messages[1]?.attachments).toHaveLength(1);
      expect(targetMirror.replica.chatMessageId).toBe(messages[1]?.id);
      expect(targetMirror.replica.chatMessageId).not.toBe(candidateId);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("does not adopt a different URL image during recovery", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const db = yield* PrismaService;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });
      yield* deliverToDiscord(source.postId, "insert");
      const earlier = yield* mediaReply(
        source.postId,
        documentNode([{ type: "image", attrs: { src: "https://93.184.216.34/earlier.gif" } }]),
      );
      yield* deliverToDiscord(earlier.commentId, "insert");
      const earlierMirror = yield* discordReplicaFor(earlier.commentId);
      const target = yield* mediaReply(
        source.postId,
        documentNode([{ type: "image", attrs: { src: "https://93.184.216.34/target.gif" } }]),
      );
      yield* pendingReplyMirror({
        commentId: target.commentId,
        rootObjectId: Option.getOrThrow(Option.fromNullable(earlierMirror.object.rootObjectId)),
        parentObjectId: earlierMirror.object.parentObjectId,
      });
      yield* db.connectReplica.update({
        where: { id: earlierMirror.replica.id },
        data: { chatMessageId: null },
      });
      const delivery = yield* deliveryFor(target.commentId, "insert");
      yield* applyDiscord({ ...delivery, attemptStartedAt: new Date(DISCORD_TEST_NOW) });
      const root = yield* discordReplicaFor(source.postId);
      const messages = yield* emulator.webhookMessages(discordThreadId(root.replica));
      const targetMirror = yield* discordReplicaFor(target.commentId);

      expect(messages).toHaveLength(2);
      expect(targetMirror.replica.chatMessageId).toBe(messages[1]?.id);
      expect(messages[1]?.embeds).toEqual([]);
      expect(messages[1]?.attachments).toHaveLength(1);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );

  it.effect("does not adopt stale media with the same original filename and byte size", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const db = yield* PrismaService;

      yield* setupDiscordConnection("launch");
      const source = yield* createSourcePost({ text: "Plan" });

      yield* deliverToDiscord(source.postId, "insert");

      const earlier = yield* mediaReply(
        source.postId,
        documentNode([imageNode("earlier-image", "Diagram")]),
      );

      yield* createOriginUpload({
        id: "earlier-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: earlier.commentId },
      });
      yield* deliverToDiscord(earlier.commentId, "insert");

      const earlierMirror = yield* discordReplicaFor(earlier.commentId);
      const rootBeforeRecovery = yield* discordReplicaFor(source.postId);
      const [candidate] = yield* emulator.webhookMessages(
        discordThreadId(rootBeforeRecovery.replica),
      );
      const candidateId = Option.getOrThrow(Option.fromNullable(candidate?.id));

      const target = yield* mediaReply(
        source.postId,
        documentNode([imageNode("different-image", "Diagram")]),
      );

      yield* createOriginUpload({
        id: "different-image",
        kind: "image",
        location: { uploadLocation: "Comment", locationId: target.commentId },
      });
      yield* pendingReplyMirror({
        commentId: target.commentId,
        rootObjectId: Option.getOrThrow(Option.fromNullable(earlierMirror.object.rootObjectId)),
        parentObjectId: earlierMirror.object.parentObjectId,
      });

      yield* db.connectReplica.update({
        where: { id: earlierMirror.replica.id },
        data: { chatMessageId: null },
      });

      const delivery = yield* deliveryFor(target.commentId, "insert");
      const outcome = yield* applyDiscord({
        ...delivery,
        attemptStartedAt: new Date(DISCORD_TEST_NOW),
      });
      const root = yield* discordReplicaFor(source.postId);
      const messages = yield* emulator.webhookMessages(discordThreadId(root.replica));
      const targetMirror = yield* discordReplicaFor(target.commentId);

      expect(outcome).toEqual(ApplyOutcome.delivered());
      expect(messages).toHaveLength(2);
      expect(messages[0]?.attachments[0]?.size).toBe(messages[1]?.attachments[0]?.size);
      expect(messages[0]?.attachments[0]?.filename).not.toBe(messages[1]?.attachments[0]?.filename);
      expect(messages[0]?.id).toBe(candidateId);
      expect(messages[0]?.attachments).toHaveLength(1);
      expect(messages[1]?.attachments).toHaveLength(1);
      expect(targetMirror.replica.chatMessageId).toBe(messages[1]?.id);
      expect(targetMirror.replica.chatMessageId).not.toBe(candidateId);
    }).pipe(Effect.provide(discordMediaDeliveryLayer())),
  );
});
