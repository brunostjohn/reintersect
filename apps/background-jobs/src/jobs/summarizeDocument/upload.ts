import type { Prisma } from "@reintersect/database";
import type { DocumentMemoryLocation } from "#memory/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option, pipe } from "effect";
import { PENDING_DERIVATION_REVISION } from "#assets/deriveAsset";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const CONVERSATION_SELECT = {
  select: { deletedAt: true, id: true, sharedWithCircles: { select: { teamId: true } } },
} as const;

export const SUMMARY_UPLOAD_SELECT = {
  id: true,
  agentAttachmentSource: true,
  createdAt: true,
  fileName: true,
  locationId: true,
  memberId: true,
  mimeType: true,
  status: true,
  uploadLocation: true,
  member: { select: { organizationId: true, userId: true } },
  derivative: {
    select: { derivationRevision: true, summarizedRevision: true, summaryText: true },
  },
  parts: {
    orderBy: { index: "asc" },
    select: { charCount: true, index: true, kind: true, label: true, text: true },
  },
  agentConversation: CONVERSATION_SELECT,
  agentConversationAttachment: {
    select: {
      assistantMessage: { select: { conversation: CONVERSATION_SELECT } },
      userMessage: { select: { conversation: CONVERSATION_SELECT } },
    },
  },
} satisfies Prisma.FileUploadSelect;

export type SummaryUpload = Prisma.FileUploadGetPayload<{ select: typeof SUMMARY_UPLOAD_SELECT }>;

export const settledDerivative = ({ derivative, parts, status }: SummaryUpload) =>
  pipe(
    Option.fromNullable(derivative),
    Option.filter(
      ({ derivationRevision, summarizedRevision }) =>
        status === "Uploaded" &&
        Array.isNonEmptyReadonlyArray(parts) &&
        derivationRevision > PENDING_DERIVATION_REVISION &&
        summarizedRevision <= derivationRevision,
    ),
  );

const uploadConversation = ({ agentConversation, agentConversationAttachment }: SummaryUpload) =>
  pipe(
    Option.firstSomeOf([
      Option.fromNullable(agentConversation),
      Option.fromNullable(agentConversationAttachment?.userMessage?.conversation),
      Option.fromNullable(agentConversationAttachment?.assistantMessage?.conversation),
    ]),
    Option.filter(({ deletedAt }) => deletedAt === null),
  );

const conversationLocation = (upload: SummaryUpload) =>
  Option.map(
    uploadConversation(upload),
    ({ id, sharedWithCircles }): DocumentMemoryLocation => ({
      kind: "conversation",
      circleIds: Array.map(sharedWithCircles, ({ teamId }) => teamId),
      conversationId: id,
    }),
  );

interface LocationLookup {
  readonly id: string;
  readonly organizationId: string;
}

const postLocation = Effect.fn("summarizeDocument.postLocation")(function* ({
  id,
  organizationId,
}: LocationLookup) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id },
    select: { id: true, teamId: true, team: { select: { orgId: true } } },
  });

  return pipe(
    Option.fromNullable(post),
    Option.filter(({ team }) => team.orgId === organizationId),
    Option.map(
      ({ id: postId, teamId }): DocumentMemoryLocation => ({ kind: "post", postId, teamId }),
    ),
  );
});

const replyLocation = Effect.fn("summarizeDocument.replyLocation")(function* ({
  id,
  organizationId,
}: LocationLookup) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id, ...PUBLISHED_COMMENT },
    select: {
      id: true,
      post: { select: { id: true, teamId: true, team: { select: { orgId: true } } } },
    },
  });

  return pipe(
    Option.fromNullable(comment),
    Option.flatMap(({ id: replyId, post }) =>
      Option.map(Option.fromNullable(post), (filed) => ({ replyId, post: filed })),
    ),
    Option.filter(({ post }) => post.team.orgId === organizationId),
    Option.map(
      ({ replyId, post }): DocumentMemoryLocation => ({
        kind: "reply",
        postId: post.id,
        replyId,
        teamId: post.teamId,
      }),
    ),
  );
});

export const loadDocumentLocation = (upload: SummaryUpload) => {
  const { organizationId } = upload.member;
  const locationId = Option.fromNullable(upload.locationId);

  return Match.value(upload.uploadLocation).pipe(
    Match.when("Post", () =>
      Option.match(locationId, {
        onNone: () => Effect.succeedNone,
        onSome: (id) => postLocation({ id, organizationId }),
      }),
    ),
    Match.when("Comment", () =>
      Option.match(locationId, {
        onNone: () => Effect.succeedNone,
        onSome: (id) => replyLocation({ id, organizationId }),
      }),
    ),
    Match.when("Message", () =>
      Effect.succeed(
        Option.orElse(conversationLocation(upload), () =>
          Option.some<DocumentMemoryLocation>({ kind: "message" }),
        ),
      ),
    ),
    Match.orElse(() => Effect.succeed(conversationLocation(upload))),
  );
};
