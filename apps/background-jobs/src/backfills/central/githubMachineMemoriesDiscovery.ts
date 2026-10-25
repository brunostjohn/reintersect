import type { Prisma } from "@reintersect/database/generatedClient";
import type { DiscoverBackfillOptions } from "./types";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect } from "effect";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

const GITHUB_PULL_REQUEST_REF_PREFIX = "github:pr:";

const GITHUB_SOURCE_PROVENANCE_WHERE = {
  sourceKind: "connector",
  externalRef: { startsWith: GITHUB_PULL_REQUEST_REF_PREFIX },
  OR: [
    { eventId: { startsWith: "comment:" } },
    { eventId: { startsWith: "review:" } },
    { eventId: { startsWith: "backfill:" } },
    { eventId: { in: ["opened", "merged"] } },
    { eventId: { startsWith: "edited:" } },
  ],
} satisfies Prisma.AgentMemoryProvenanceWhereInput;

export const discoverGithubMachineMemories = Effect.fn("backfills.githubMachineMemories.discover")(
  function* (request: DiscoverBackfillOptions) {
    const db = yield* PrismaService;

    const pullRequests = yield* db.connectorResource.findMany({
      where: {
        id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
        organizationId: workspaceFilter(request.scope),
        provider: "Github",
        externalRef: { startsWith: GITHUB_PULL_REQUEST_REF_PREFIX },
        createdAt: { lte: request.cutoff },
        provenance: {
          some: {
            sourceKind: "connector",
            memory: {
              ...AGENT_MEMORY_CURRENT_WHERE,
              createdAt: { lte: request.cutoff },
              provenance: { every: GITHUB_SOURCE_PROVENANCE_WHERE },
            },
          },
        },
      },
      select: { id: true, organizationId: true },
      orderBy: { id: "asc" },
      take: MEDIA_PAGE_SIZE,
    });

    return mediaPage({
      request,
      phases: 1,
      items: Array.map(pullRequests, ({ id, organizationId }) => ({
        kind: "pull_request",
        id,
        workspaceIds: [organizationId],
        attributes: {},
      })),
    });
  },
);
