import type { StagedUploads } from "@reintersect/database/browser";
import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, FABIA_MEMBER_ID } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";
import { BRUNO_CTX, createFileUpload, runMutator } from "#__test__/index";
import { circleChatServerMutators } from "#mutations/server/circleChat";
import { messageServerMutators } from "#mutations/server/message";

export const STAGED_TEXT = "Look at this";

const STAGED_IMAGE = [
  {
    localId: "local-image",
    deviceId: "device-test",
    kind: "image",
    fileName: "a.png",
    mimeType: "image/png",
    size: 10,
  },
] as const;

export const STAGED_IMAGE_AND_DECK = [
  ...STAGED_IMAGE,
  {
    localId: "local-deck",
    deviceId: "device-test",
    kind: "file",
    fileName: "deck.pdf",
    mimeType: "application/pdf",
    size: 20,
  },
] as const;

export const imageContent = (imageId: string): JSONContent => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: STAGED_TEXT }] },
    { type: "image", attrs: { id: imageId, src: imageId } },
  ],
});

export const finishedImage = createFileUpload({ fileName: "a.png", mimeType: "image/png" }).pipe(
  Effect.map(({ id }) => id),
);

export const sendStagedChatMessage = Effect.fn("test.sendStagedChatMessage")(function* (
  stagedUploads: StagedUploads = STAGED_IMAGE,
) {
  const createdAt = Date.now() - 60_000;
  const id = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument(STAGED_TEXT),
      uploadStaged: true,
      stagedUploads,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

export const queueChatMessageBehind = Effect.fn("test.queueChatMessageBehind")(function* (
  headId: string,
) {
  const createdAt = Date.now() - 30_000;
  const id = createId();

  yield* runMutator(circleChatServerMutators.send, {
    args: {
      teamId: ALL_HANDS_TEAM_ID,
      id,
      eventId: createUlid(createdAt),
      createdAt,
      content: textDocument("And this"),
      uploadStaged: true,
      stagedUploads: [],
      queuedBehind: headId,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});

export const sendStagedDirectMessage = Effect.fn("test.sendStagedDirectMessage")(function* (
  stagedUploads: StagedUploads = STAGED_IMAGE,
) {
  const id = createId();

  yield* runMutator(messageServerMutators.create, {
    args: {
      id,
      content: textDocument(STAGED_TEXT),
      toMemberId: FABIA_MEMBER_ID,
      createdAt: Date.now() - 60_000,
      conversationId: createId(),
      reverseConversationId: createId(),
      uploadStaged: true,
      stagedUploads,
    },
    ctx: BRUNO_CTX,
  });

  return id;
});
