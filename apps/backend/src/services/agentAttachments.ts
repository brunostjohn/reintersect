import type { Headers as EffectHeaders } from "@effect/platform";
import type { BackendAnalyticsEvent, CaptureArgs } from "@reintersect/effect/services";
import type { Paid } from "#middleware/paid/definition";
import { createId } from "@paralleldrive/cuid2";
import { agentConversationAccessibleBy, PrismaService } from "@reintersect/database";
import { GenericError, NotAllowedError, NotFoundError } from "@reintersect/effect/errors";
import { isTransformableFile } from "@reintersect/effect/imageVariants";
import {
  AGENT_ATTACHMENT_URL_EXPIRY_SECONDS,
  AnalyticsService,
  S3Service,
} from "@reintersect/effect/services";
import { Array, Duration, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { pendingTransformStatus, scheduleImageTransform } from "#imageTransforms";
import { AuthMiddlewareImpl } from "#middleware/auth/implementation";
import { makeOrgAndMemberCache, OrgMiddlewareImpl } from "#middleware/org/implementation";
import { makePaidCache, PaidMiddlewareImpl } from "#middleware/paid/implementation";
import {
  attachmentKeyConversationId,
  attachmentResponse,
  conversationAttachmentPrefix,
  type FinalizeOptions,
  finalizedAttachmentKey,
  MAX_MESSAGE_ATTACHMENT_BYTES,
  mediaCategory,
  messageAttachmentPrefix,
  type ReserveOptions,
  safeFilename,
  sourceFromWire,
  sourceToWire,
  UNFINISHED_ATTACHMENT_PREFIX,
  unfinishedAttachmentKey,
} from "#services/agentAttachmentTypes";
import { BetterAuth } from "#services/betterAuth";
import { type DownloadVariant, jpegDownloadRung } from "#utils/imageDownload";
import { isVideoUpload, scheduleVideoIngest } from "#videoIngest";

export const AGENT_ATTACHMENT_CONTENT_EXPIRY = Duration.hours(1);

interface DownloadOptions {
  readonly id: string;
  readonly actor: Paid;
  readonly variant: DownloadVariant | undefined;
}

export class AgentAttachments extends Effect.Service<AgentAttachments>()(
  "@reintersect/backend/services/AgentAttachments",
  {
    effect: Effect.gen(function* () {
      const auth = yield* BetterAuth;
      const db = yield* PrismaService;
      const s3 = yield* S3Service;
      const analytics = yield* AnalyticsService;

      const orgCache = yield* makeOrgAndMemberCache;
      const paidCache = yield* makePaidCache;

      const authenticate = PaidMiddlewareImpl({
        isPaid: (organizationId) => paidCache.getEither(organizationId),
        orgMiddleware: OrgMiddlewareImpl(AuthMiddlewareImpl(auth), (key) => orgCache.get(key)),
      });

      const capture = <Event extends BackendAnalyticsEvent>(
        actor: Paid,
        event: Event,
        ...args: CaptureArgs<Event>
      ) =>
        analytics
          .sessionFromAuth(actor)
          .capture(event, ...args)
          .pipe(Effect.ignore);

      const ownedConversation = Effect.fn("agentAttachments.ownedConversation")(function* (
        conversationId: string,
        actor: Paid,
      ) {
        const conversation = yield* db.memberAgentConversation
          .findUnique({
            where: { id: conversationId },
            select: { organizationId: true, memberId: true, deletedAt: true, parentId: true },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

        if (conversation === null) return false;
        if (conversation.deletedAt !== null || conversation.parentId !== null)
          return yield* new NotFoundError({ message: "Conversation not found" });
        if (conversation.organizationId !== actor.org.id) {
          return yield* new NotAllowedError({ message: "Conversation access denied" });
        }

        const participant = yield* db.memberAgentConversationParticipant
          .findFirst({
            where: { conversationId, memberId: actor.member.id },
            select: { id: true },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));
        if (conversation.memberId !== actor.member.id && participant === null) {
          return yield* new NotAllowedError({ message: "Conversation access denied" });
        }

        return true;
      });

      const accessibleConversation = Effect.fn("agentAttachments.accessibleConversation")(
        function* (conversationId: string, actor: Paid) {
          const conversation = yield* db.memberAgentConversation
            .findFirst({
              where: {
                id: conversationId,
                organizationId: actor.org.id,
                deletedAt: null,
                AND: [
                  agentConversationAccessibleBy({
                    memberId: actor.member.id,
                    orgId: actor.org.id,
                    userId: actor.user.id,
                  }),
                ],
              },
              select: { id: true },
            })
            .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

          if (conversation === null) {
            return yield* new NotAllowedError({ message: "Conversation access denied" });
          }
        },
      );

      const ownedFile = Effect.fn("agentAttachments.ownedFile")(function* (
        id: string,
        actor: Paid,
      ) {
        return yield* db.fileUpload
          .findFirst({
            where: {
              id,
              memberId: actor.member.id,
              uploadLocation: null,
              agentAttachmentSource: { not: null },
              agentConversationAttachment: { is: null },
            },
            include: { member: { select: { organizationId: true } } },
          })
          .pipe(
            Effect.map(Option.fromNullable),
            Effect.flatMap(
              Option.match({
                onNone: () => Effect.fail(new NotFoundError({ message: "Attachment not found" })),
                onSome: Effect.succeed,
              }),
            ),
            Effect.mapError((error) =>
              error instanceof NotFoundError ? error : new DbError({ message: String(error) }),
            ),
          );
      });

      const reserve = Effect.fn("agentAttachments.reserve")(function* (options: ReserveOptions) {
        if (!(Number.isSafeInteger(options.fileSize) && options.fileSize >= 0)) {
          return yield* new GenericError({ message: "Attachment size must be zero or greater" });
        }
        if (options.fileSize > MAX_MESSAGE_ATTACHMENT_BYTES) {
          return yield* new GenericError({ message: "Attachments can total at most 250 MB." });
        }

        const conversationExists = yield* ownedConversation(options.conversationId, options.actor);

        const normalized = safeFilename(options.fileName);
        const id = createId();
        const key = unfinishedAttachmentKey({
          orgId: options.actor.org.id,
          conversationId: options.conversationId,
          userMessageId: options.userMessageId,
          fileUploadId: id,
          fileName: normalized,
        });
        const mimeType = options.mimeType.trim() || "application/octet-stream";
        if (mimeType.length > 255 || !/^[\w!#$&^_.+-]+\/[\w!#$&^_.+-]+$/u.test(mimeType)) {
          return yield* new GenericError({ message: "Attachment MIME type is invalid" });
        }
        const file = yield* db.fileUpload
          .create({
            data: {
              id,
              memberId: options.actor.member.id,
              fileName: normalized,
              mimeType,
              fileSize: options.fileSize,
              uploadLocation: null,
              locationId: options.userMessageId,
              bucket: s3.agentAttachmentsBucket,
              objectUrl: key,
              status: "Pending",
              agentAttachmentSource: sourceFromWire[options.source],
              agentConversationId: conversationExists ? options.conversationId : null,
            },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));
        const uploadUrl = yield* s3
          .createAgentAttachmentUpload({
            key,
            contentLength: options.fileSize,
            contentType: file.mimeType,
          })
          .pipe(
            Effect.catchAllCause((cause) =>
              db.fileUpload
                .delete({ where: { id } })
                .pipe(Effect.ignore, Effect.andThen(Effect.failCause(cause))),
            ),
          );

        return { attachment: attachmentResponse(file), uploadUrl };
      });

      const complete = Effect.fn("agentAttachments.complete")(function* (
        id: string,
        etag: string,
        actor: Paid,
      ) {
        const file = yield* ownedFile(id, actor);
        if (file.status === "Uploaded") return attachmentResponse(file);
        if (!file.objectUrl.startsWith(UNFINISHED_ATTACHMENT_PREFIX) || file.status !== "Pending") {
          return yield* new NotAllowedError({ message: "Attachment is not awaiting upload" });
        }
        const metadata = yield* s3.headAgentAttachment(file.objectUrl);
        const expectedEtag = etag.replaceAll('"', "");
        if (
          metadata.contentLength !== file.fileSize ||
          metadata.contentType !== file.mimeType ||
          metadata.etag === "" ||
          metadata.etag !== expectedEtag
        ) {
          return yield* new GenericError({
            message: "Uploaded attachment did not match its reservation",
          });
        }

        const completed = yield* db.fileUpload
          .update({
            where: { id: file.id },
            data: { status: "Uploaded", ...pendingTransformStatus(file) },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));
        yield* scheduleImageTransform({ _tag: "file", fileUploadId: file.id }).pipe(
          Effect.when(() => isTransformableFile(file)),
        );
        yield* capture(actor, "agent_attachment_upload_completed", {
          attachment_id: file.id,
          conversation_id: attachmentKeyConversationId(file.objectUrl),
          byte_size: file.fileSize,
          media_category: mediaCategory(file.mimeType),
          source: sourceToWire[file.agentAttachmentSource ?? "Picker"],
        });
        return attachmentResponse(completed);
      });

      const finalize = Effect.fn("agentAttachments.finalize")(function* (options: FinalizeOptions) {
        if (new Set(options.attachmentIds).size !== options.attachmentIds.length) {
          return yield* new GenericError({ message: "Attachments may not be repeated" });
        }

        yield* ownedConversation(options.conversationId, options.actor);

        const persisted = yield* db.memberAgentConversationUserMessage
          .findUnique({
            where: { id: options.userMessageId },
            select: {
              conversationId: true,
              authorId: true,
              attachments: {
                orderBy: { position: "asc" },
                select: { fileUpload: true },
              },
            },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));
        if (persisted !== null) {
          const replayFiles = Array.map(persisted.attachments, ({ fileUpload }) => fileUpload);
          const isExactReplay =
            persisted.conversationId === options.conversationId &&
            persisted.authorId === options.actor.member.id &&
            replayFiles.length === options.attachmentIds.length &&
            Array.every(
              replayFiles,
              (file, position) =>
                file.id === options.attachmentIds[position] &&
                file.memberId === options.actor.member.id,
            );

          if (!isExactReplay) {
            return yield* new NotAllowedError({
              message: "This message has already been sent with different attachments",
            });
          }

          return Array.map(replayFiles, attachmentResponse);
        }

        const finalizedPrefix = messageAttachmentPrefix({
          orgId: options.actor.org.id,
          conversationId: options.conversationId,
          userMessageId: options.userMessageId,
        });
        const unfinishedPrefix = `${UNFINISHED_ATTACHMENT_PREFIX}${finalizedPrefix}`;
        const files = yield* db.fileUpload
          .findMany({
            where: {
              id: { in: [...options.attachmentIds] },
              memberId: options.actor.member.id,
              uploadLocation: null,
              agentAttachmentSource: { not: null },
              agentConversationAttachment: { is: null },
              locationId: options.userMessageId,
            },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

        if (
          files.length !== options.attachmentIds.length ||
          Array.some(
            files,
            ({ objectUrl, status }) =>
              status !== "Uploaded" ||
              !(objectUrl.startsWith(unfinishedPrefix) || objectUrl.startsWith(finalizedPrefix)),
          )
        ) {
          return yield* new NotAllowedError({ message: "One or more attachments are not ready" });
        }
        if (
          Array.reduce(files, 0, (total, file) => total + file.fileSize) >
          MAX_MESSAGE_ATTACHMENT_BYTES
        ) {
          return yield* new GenericError({ message: "Attachments can total at most 250 MB." });
        }

        const byId = new Map(files.map((file) => [file.id, file]));
        const finalized = yield* Effect.forEach(
          options.attachmentIds,
          (id) =>
            Effect.gen(function* () {
              const file = byId.get(id);
              if (file === undefined)
                return yield* new NotFoundError({ message: "Attachment not found" });
              if (!file.objectUrl.startsWith(UNFINISHED_ATTACHMENT_PREFIX))
                return attachmentResponse(file);

              const destinationKey = finalizedAttachmentKey({
                orgId: options.actor.org.id,
                conversationId: options.conversationId,
                userMessageId: options.userMessageId,
                fileUploadId: file.id,
                fileName: file.fileName,
              });

              yield* s3.copyAgentAttachment({ sourceKey: file.objectUrl, destinationKey });
              const destination = yield* s3.headAgentAttachment(destinationKey);
              if (
                destination.contentLength !== file.fileSize ||
                destination.contentType !== file.mimeType
              ) {
                yield* s3.deleteAgentAttachment(destinationKey).pipe(Effect.ignore);
                return yield* new GenericError({
                  message: "Couldn't verify the uploaded file.",
                });
              }
              const updated = yield* db.fileUpload
                .update({ where: { id: file.id }, data: { objectUrl: destinationKey } })
                .pipe(Effect.mapError((error) => new DbError({ message: error.message })));
              yield* s3.deleteAgentAttachment(file.objectUrl).pipe(Effect.ignore);
              return attachmentResponse(updated);
            }),
          { concurrency: 3 },
        );

        yield* Effect.forEach(
          Array.filter(files, (file) => isVideoUpload(file.mimeType)),
          (file) => scheduleVideoIngest(file.id),
          { discard: true },
        );

        return finalized;
      });

      const cancel = Effect.fn("agentAttachments.cancel")(function* (id: string, actor: Paid) {
        const file = yield* ownedFile(id, actor);
        yield* s3.deleteAgentAttachment(file.objectUrl).pipe(Effect.ignore);
        yield* db.fileUpload
          .delete({ where: { id: file.id } })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));
      });

      const restore = Effect.fn("agentAttachments.restore")(function* (
        conversationId: string,
        actor: Paid,
      ) {
        yield* ownedConversation(conversationId, actor);

        const finalizedPrefix = conversationAttachmentPrefix({
          orgId: actor.org.id,
          conversationId,
        });
        const queued = yield* db.memberAgentConversationQueuedMessage
          .findMany({
            where: {
              conversationId,
              kind: "Queued",
              status: { in: ["Pending", "Claimed"] },
            },
            select: { attachmentIds: true },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

        return yield* db.fileUpload
          .findMany({
            where: {
              memberId: actor.member.id,
              uploadLocation: null,
              agentAttachmentSource: { not: null },
              status: { in: ["Pending", "Uploaded"] },
              OR: [
                {
                  objectUrl: {
                    startsWith: `${UNFINISHED_ATTACHMENT_PREFIX}${finalizedPrefix}`,
                  },
                },
                { objectUrl: { startsWith: finalizedPrefix } },
              ],
              agentConversationAttachment: { is: null },
              id: { notIn: queued.flatMap((row) => row.attachmentIds) },
            },
            orderBy: { createdAt: "asc" },
          })
          .pipe(
            Effect.map(Array.map(attachmentResponse)),
            Effect.mapError((error) => new DbError({ message: error.message })),
          );
      });

      const readableAttachment = Effect.fn("agentAttachments.readableAttachment")(function* (
        id: string,
        actor: Paid,
      ) {
        const attachment = yield* db.memberAgentConversationAttachment
          .findUnique({
            where: { fileUploadId: id },
            include: {
              fileUpload: { include: { member: { select: { organizationId: true } } } },
              userMessage: { select: { conversationId: true } },
              assistantMessage: { select: { conversationId: true } },
            },
          })
          .pipe(Effect.mapError((error) => new DbError({ message: error.message })));

        if (attachment === null) {
          const draft = yield* ownedFile(id, actor);

          return {
            file: draft,
            conversationId: attachmentKeyConversationId(draft.objectUrl),
            messageRole: "user" as const,
          };
        }

        const conversationId =
          attachment.userMessage?.conversationId ?? attachment.assistantMessage?.conversationId;
        if (conversationId === undefined)
          return yield* new NotFoundError({ message: "Attachment not found" });

        yield* accessibleConversation(conversationId, actor);

        return {
          file: attachment.fileUpload,
          conversationId,
          messageRole:
            attachment.userMessageId === null ? ("assistant" as const) : ("user" as const),
        };
      });

      const download = Effect.fn("agentAttachments.download")(function* ({
        id,
        actor,
        variant,
      }: DownloadOptions) {
        const { conversationId, file, messageRole } = yield* readableAttachment(id, actor);

        const rung = jpegDownloadRung({ file, orgId: file.member.organizationId, variant });

        const response = yield* Option.match(rung, {
          onNone: () =>
            s3
              .getAgentAttachment(file.objectUrl, { fileName: file.fileName })
              .pipe(
                Effect.map((url) => ({ url, fileName: file.fileName, mimeType: file.mimeType })),
              ),
          onSome: ({ key, fileName, mimeType }) =>
            s3
              .getFile({
                key,
                cdn: "aphrodite",
                fileName,
                expireIn: AGENT_ATTACHMENT_URL_EXPIRY_SECONDS,
              })
              .pipe(Effect.map((url) => ({ url, fileName, mimeType }))),
        });

        yield* capture(actor, "agent_attachment_downloaded", {
          conversation_id: conversationId,
          message_role: messageRole,
          attachment_id: file.id,
          media_category: mediaCategory(file.mimeType),
        });

        return response;
      });

      const content = Effect.fn("agentAttachments.content")(function* (id: string, actor: Paid) {
        const { file } = yield* readableAttachment(id, actor);

        if (!file.mimeType.startsWith("image/"))
          return yield* new NotFoundError({ message: "Attachment not found" });

        return yield* s3.getAgentAttachment(file.objectUrl, {
          expiresIn: Duration.toSeconds(AGENT_ATTACHMENT_CONTENT_EXPIRY),
        });
      });

      return {
        authenticate: (headers?: EffectHeaders.Headers) => authenticate({ headers }),
        reserve,
        complete,
        finalize,
        cancel,
        restore,
        download,
        content,
      };
    }),
  },
) {}
