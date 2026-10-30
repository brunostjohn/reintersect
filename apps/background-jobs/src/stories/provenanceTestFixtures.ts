import { createId } from "@paralleldrive/cuid2";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Array, Effect } from "effect";

const ARCHIVED_AT = new Date("2026-08-01T09:00:00.000Z");

export interface ImportLinks {
  readonly teamId: string;
  readonly postIds?: ReadonlyArray<string>;
  readonly commentIds?: ReadonlyArray<string>;
}

export const linkToImport = Effect.fn("test.stories.linkToImport")(function* ({
  teamId,
  postIds = [],
  commentIds = [],
}: ImportLinks) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.create({
    data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "oauth" },
    select: { id: true },
  });
  const archived = (link: { readonly postId: string } | { readonly commentId: string }) => ({
    id: createId(),
    organizationId: REINTERSECT_ORG_ID,
    importId: chatImport.id,
    provider: "slack" as const,
    teamId,
    sourceChannelId: "C_IMPORTED",
    sourceChannelName: "imported",
    sourceMessageId: createId(),
    kind: "message" as const,
    plainText: "Imported from Slack.",
    createdAt: ARCHIVED_AT,
    ...link,
  });

  yield* db.chatArchiveMessage.createMany({
    data: [
      ...Array.map(postIds, (postId) => archived({ postId })),
      ...Array.map(commentIds, (commentId) => archived({ commentId })),
    ],
  });
});
