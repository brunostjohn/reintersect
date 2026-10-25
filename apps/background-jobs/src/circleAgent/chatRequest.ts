import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { hasAccessToFile } from "@reintersect/effect/services";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { MESSAGE_ATTACHMENTS_SELECT, withMessageAttachments } from "#ai/messageAttachments";
import { documentVoiceMemoHeadlines } from "#voiceMemos/headlines";

const ORG_SELECT = { select: { orgId: true } } as const;

interface ChatRequestOptions {
  readonly sourceReplyId: string | null;
  readonly fallback: string;
}

export const loadChatRequest = Effect.fn("circleAgent.chatRequest")(function* ({
  sourceReplyId,
  fallback,
}: ChatRequestOptions) {
  const db = yield* PrismaService;

  const reply = yield* Effect.transposeMapOption(Option.fromNullable(sourceReplyId), (id) =>
    db.teamMessageBoardPostComment.findUnique({
      where: { id },
      select: {
        content: true,
        attachments: MESSAGE_ATTACHMENTS_SELECT,
        team: ORG_SELECT,
        post: { select: { team: ORG_SELECT } },
      },
    }),
  );
  const found = Option.flatMap(reply, Option.fromNullable);
  const content = Option.map(found, ({ content: stored, attachments }) =>
    withMessageAttachments({ content: stored as JSONContent, attachments }),
  );
  const organizationId = Option.flatMapNullable(
    found,
    ({ team, post }) => team?.orgId ?? post?.team.orgId,
  );
  const voiceMemos = yield* pipe(
    Option.all([organizationId, content]),
    Effect.transposeMapOption(([orgId, document]) =>
      documentVoiceMemoHeadlines({ organizationId: orgId, documents: [document] }),
    ),
    Effect.map(Option.getOrElse(() => HashMap.empty<string, string>())),
  );
  const plainText = yield* Option.match(content, {
    onNone: () => Effect.succeed(fallback),
    onSome: (document) =>
      convertToPlainText("comments", document, { voiceMemos }).pipe(
        Effect.catchTag("ConvertToTextError", () => Effect.succeed(fallback)),
      ),
  });

  return { content, plainText };
});

interface RequestAttachmentIdsOptions {
  readonly content: Option.Option<JSONContent>;
  readonly memberId: string;
}

export const requestAttachmentIds = Effect.fn("circleAgent.requestAttachmentIds")(function* ({
  content,
  memberId,
}: RequestAttachmentIdsOptions) {
  const db = yield* PrismaService;

  const assetIds = pipe(Array.fromOption(content), Array.flatMap(getUploadAssetIds), Array.dedupe);

  if (Array.isEmptyReadonlyArray(assetIds)) return Array.empty<string>();

  const attached = yield* db.memberAgentConversationAttachment.findMany({
    where: { fileUploadId: { in: assetIds } },
    select: { fileUploadId: true },
  });
  const unattached = Array.difference(
    assetIds,
    Array.map(attached, ({ fileUploadId }) => fileUploadId),
  );
  const accessible = yield* Effect.forEach(
    unattached,
    (fileId) =>
      hasAccessToFile({ fileId, memberId }).pipe(
        Effect.as(Option.some(fileId)),
        Effect.catchTags({
          NotAllowedError: () => Effect.succeed(Option.none<string>()),
          NotFoundError: () => Effect.succeed(Option.none<string>()),
          GenericError: (cause) =>
            Effect.logWarning("Left a request file out of a circle chat", {
              cause,
              fileId,
            }).pipe(Effect.as(Option.none<string>())),
        }),
      ),
    { concurrency: "unbounded" },
  );

  return Array.getSomes(accessible);
});
