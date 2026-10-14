import type { Prisma } from "@reintersect/database/generatedClient";
import type { DiscoverBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

export const unlinkedDmUploadsWhere = (cutoff: Date) =>
  ({
    uploadLocation: "Message",
    locationId: { not: null },
    memberChatMessageId: null,
    createdAt: { lte: cutoff },
  }) satisfies Prisma.FileUploadWhereInput;

export const discoverDmUploadLinks = Effect.fn("backfills.dmUploadLinks.discover")(function* (
  request: DiscoverBackfillOptions,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: {
      id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
      organizationId: workspaceFilter(request.scope),
      fileUploads: { some: unlinkedDmUploadsWhere(request.cutoff) },
    },
    select: { id: true, organizationId: true },
    orderBy: { id: "asc" },
    take: MEDIA_PAGE_SIZE,
  });

  return mediaPage({
    request,
    phases: 1,
    items: Array.map(members, ({ id, organizationId }) => ({
      kind: "member",
      id,
      workspaceIds: [organizationId],
      attributes: {},
    })),
  });
});
