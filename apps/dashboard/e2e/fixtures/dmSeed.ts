import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, Option } from "effect";
import { TestRuntime } from "$e2e/fixtures/db";

export type DmPairMemberIds = readonly [string, string];

const partnerOf = ([left, right]: DmPairMemberIds, memberId: string) =>
  memberId === left ? right : left;

export interface DmAttachmentSeed {
  fileName: string;
  fileSize?: number;
  mimeType?: string;
}

export interface DmMessageSeed {
  fromMemberId: string;
  text: string;
  attachment?: DmAttachmentSeed;
  replyToIndex?: number;
  sentAt?: Date;
}

export interface SeededDmMessage {
  id: string;
  attachmentId: string | null;
  fromMemberId: string;
  sentAt: Date;
  text: string;
  toMemberId: string;
}

interface CreateDmThreadOptions {
  memberIds: DmPairMemberIds;
  messages: readonly DmMessageSeed[];
  unreadForMemberId?: string;
}

export const createDmThread = async ({
  memberIds,
  messages,
  unreadForMemberId,
}: CreateDmThreadOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const nowMs = Date.now() - messages.length;
    const planned = Array.map(messages, (message, index) => ({
      ...message,
      id: createId(),
      attachmentId: message.attachment === undefined ? null : createId(),
      sentAt: message.sentAt ?? new Date(nowMs + index),
      toMemberId: partnerOf(memberIds, message.fromMemberId),
    }));
    const [left, right] = memberIds;
    const directions = [
      { fromMemberId: left, toMemberId: right },
      { fromMemberId: right, toMemberId: left },
    ];

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* Effect.forEach(
          planned,
          (message) =>
            db.memberChatMessage.create({
              data: {
                id: message.id,
                content: textDocument(message.text),
                createdAt: message.sentAt,
                updatedAt: message.sentAt,
                fromMemberId: message.fromMemberId,
                toMemberId: message.toMemberId,
                replyToMessageId:
                  message.replyToIndex === undefined
                    ? null
                    : (planned[message.replyToIndex]?.id ?? null),
              },
            }),
          { discard: true },
        );
        yield* Effect.forEach(
          planned,
          (message) =>
            Effect.transposeMapOption(Option.fromNullable(message.attachment), (attachment) =>
              db.fileUpload.create({
                data: {
                  id: message.attachmentId ?? createId(),
                  bucket: "e2e-fixtures",
                  fileName: attachment.fileName,
                  fileSize: attachment.fileSize ?? 24_576,
                  locationId: message.id,
                  memberChatMessageId: message.id,
                  memberId: message.fromMemberId,
                  mimeType: attachment.mimeType ?? "application/pdf",
                  objectUrl: `e2e/dm/${attachment.fileName}`,
                  status: "Uploaded",
                  uploadLocation: "Message",
                },
              }),
            ),
          { discard: true },
        );
        yield* Effect.forEach(
          directions,
          ({ fromMemberId, toMemberId }) => {
            const incoming = Array.filter(
              planned,
              (message) => message.fromMemberId === fromMemberId,
            );
            const unread = toMemberId === unreadForMemberId;
            const lastIncomingId = Option.map(Array.last(incoming), ({ id }) => id);
            const state = {
              eventCount: planned.length,
              lastReadMessageId: unread ? null : Option.getOrNull(lastIncomingId),
              messageCount: planned.length,
              unreadCount: unread ? incoming.length : 0,
            };

            return db.memberChatConversation.upsert({
              where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
              create: { id: createId(), fromMemberId, toMemberId, ...state },
              update: state,
            });
          },
          { discard: true },
        );
      }),
    );

    return Array.map(
      planned,
      ({ id, attachmentId, fromMemberId, sentAt, text, toMemberId }): SeededDmMessage => ({
        id,
        attachmentId,
        fromMemberId,
        sentAt,
        text,
        toMemberId,
      }),
    );
  }).pipe(TestRuntime.runPromise);
