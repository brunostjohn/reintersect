import type { JSONContent } from "@tiptap/core";
import { StagedUploadsSchema } from "@reintersect/database/browser";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import { hasNode } from "@reintersect/tiptap/isomorphic";
import {
  TiptapContentSchema,
  TiptapPossiblyEmptyContentSchema,
} from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import {
  DropStagedDirectMessageArgsSchema,
  MarkStagedDirectMessageFailedArgsSchema,
  messageClientMutators,
  PublishStagedDirectMessageArgsSchema,
} from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { announceDeletedHostBlocks, syncIntegrationBlockHost } from "#apps/blocks/hostSync";
import { recordDirectMessageDeleted } from "#dmExtras/history";
import { afterDirectMessageDeleted, afterDirectMessageEdited } from "#dmExtras/hooks";
import { completeDirectMessageSend } from "#dmExtras/sent";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { validateDmQuotes } from "#mutations/server/dmQuoteValidation";
import { deferEvidencePurge, evidenceRefsOf } from "#mutations/server/stories/evidencePurge";
import { stagedSendContentIssue } from "#stagedMessages/content";
import { publishStagedDirectMessage } from "#stagedMessages/direct";
import { reconcileEditedVoiceMemos } from "#voiceMemos/write";
import { defineServerEffectMutator } from "#zero/effect/server";
import { deleteAssociatedUploads, reassociateUploads } from "#zero/helpers/files";

const directMessagePollIssue = (content: JSONContent) =>
  (content.type !== "poll" && !hasNode(content, "poll")) || "Polls belong in posts or replies";

const DirectMessageContentSchema = TiptapContentSchema.pipe(Schema.filter(directMessagePollIssue));

const StagedDirectMessageContentSchema = TiptapPossiblyEmptyContentSchema.pipe(
  Schema.filter(directMessagePollIssue),
);

export const messageServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      content: StagedDirectMessageContentSchema,
      toMemberId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
      conversationId: Cuid2Schema,
      reverseConversationId: Cuid2Schema,
      replyToMessageId: Schema.optional(Schema.String),
      uploadStaged: Schema.optional(Schema.Boolean),
      stagedUploads: Schema.optional(StagedUploadsSchema),
      queuedBehind: Schema.optional(Cuid2Schema),
    }).pipe(Schema.filter(stagedSendContentIssue)),
    Effect.fn("message.create.server")(function* ({
      args: {
        content: submittedContent,
        toMemberId,
        id,
        createdAt: rawCreatedAt,
        conversationId,
        reverseConversationId,
        replyToMessageId,
        uploadStaged,
        stagedUploads,
        queuedBehind,
      },
      ctx,
    }) {
      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      const { content, callQuotes } = yield* validateDmQuotes({
        content: submittedContent,
        partnerMemberId: toMemberId,
        ctx,
      });

      yield* messageClientMutators.create.effect({
        args: {
          content,
          toMemberId,
          id,
          createdAt,
          conversationId,
          reverseConversationId,
          replyToMessageId,
          uploadStaged,
          stagedUploads,
          queuedBehind,
        },
        ctx,
      });

      if (uploadStaged === true) return;

      yield* completeDirectMessageSend({
        ctx,
        messageId: id,
        toMemberId,
        replyToMessageId: replyToMessageId ?? null,
        content,
        createdAt,
        callQuotes,
      });
    }),
  ),

  publishStaged: defineServerEffectMutator(
    Schema.Struct({
      ...PublishStagedDirectMessageArgsSchema.fields,
      content: DirectMessageContentSchema,
    }),
    Effect.fn("message.publishStaged.server")(function* ({ args, ctx }) {
      yield* publishStagedDirectMessage({ ctx, ...args });
    }),
  ),

  dropStaged: defineServerEffectMutator(
    DropStagedDirectMessageArgsSchema,
    Effect.fn("message.dropStaged.server")(function* ({ args, ctx }) {
      yield* messageClientMutators.dropStaged.effect({ args, ctx });
    }),
  ),

  markStagedFailed: defineServerEffectMutator(
    MarkStagedDirectMessageFailedArgsSchema,
    Effect.fn("message.markStagedFailed.server")(function* ({ args, ctx }) {
      yield* messageClientMutators.markStagedFailed.effect({ args, ctx });
    }),
  ),

  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: DirectMessageContentSchema,
    }),
    Effect.fn("message.edit.server")(function* ({
      args: { id, content: submittedContent },
      ctx: { memberId, ...restCtx },
    }) {
      const tx = yield* TransactionService;

      const stored = yield* tx.run(
        builder.memberChatMessage.where("id", "=", id).where("fromMemberId", "=", memberId).one(),
      );
      const validated = yield* Effect.transposeMapOption(
        Option.fromNullable(stored),
        ({ content: storedContent, toMemberId }) =>
          validateDmQuotes({
            content: submittedContent,
            storedContent: storedContent as JSONContent,
            partnerMemberId: toMemberId,
            ctx: { memberId, ...restCtx },
          }),
      );
      const content = Option.match(validated, {
        onNone: () => submittedContent,
        onSome: (quotes) => quotes.content,
      });

      yield* reconcileEditedVoiceMemos({
        host: { kind: "message", id },
        previous: stored?.content as JSONContent | undefined,
        next: content,
      });
      yield* messageClientMutators.edit.effect({
        args: { id, content },
        ctx: { memberId, ...restCtx },
      });

      yield* syncIntegrationBlockHost({ kind: "message", id }, { memberId, ...restCtx });

      yield* reassociateUploads(memberId, "Message", id, content);
      yield* defer(
        afterDirectMessageEdited({
          ctx: { memberId, ...restCtx },
          messageId: id,
          previousContent: Option.map(
            Option.fromNullable(stored),
            ({ content: storedContent }) => storedContent as JSONContent,
          ),
          content,
        }),
      );
    }),
  ),

  delete: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("message.delete.server")(function* ({ args: { id }, ctx: { memberId, ...restCtx } }) {
      yield* recordDirectMessageDeleted({
        messageId: id,
        organizationId: restCtx.orgId,
        actorId: memberId,
      });
      yield* announceDeletedHostBlocks({ kind: "message", id });
      yield* messageClientMutators.delete.effect({
        args: { id },
        ctx: { memberId, ...restCtx },
      });

      yield* deleteAssociatedUploads("Message", id);
      yield* defer(afterDirectMessageDeleted(id));
      yield* deferEvidencePurge({
        organizationId: restCtx.orgId,
        refs: evidenceRefsOf("dmMessage", [id]),
      });
    }),
  ),
};
