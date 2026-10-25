import type { DiscoverBackfillOptions } from "./types";
import type { UnfiledChatMemoryParameters } from "./unfiledChatMemory";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { memoryEnabled } from "#memory/flag";
import { MEDIA_PAGE_SIZE, mediaPage, workspaceFilter } from "./mediaDiscovery";

interface DiscoverUnfiledChatMemoryOptions extends Omit<DiscoverBackfillOptions, "parameters"> {
  readonly parameters: UnfiledChatMemoryParameters;
}

export const discoverUnfiledChatMemory = Effect.fn("backfill.unfiledChatMemory.discover")(
  function* (request: DiscoverUnfiledChatMemoryOptions) {
    const db = yield* PrismaService;

    const circles = yield* db.team.findMany({
      where: {
        id: request.cursor?.after ? { gt: request.cursor.after } : undefined,
        kind: "chat",
        orgId: workspaceFilter(request.scope),
        createdAt: { lte: request.cutoff },
      },
      select: { id: true, orgId: true },
      orderBy: { id: "asc" },
      take: MEDIA_PAGE_SIZE,
    });
    const circleIds = Array.map(circles, ({ id }) => id);
    const counts = yield* db.teamMessageBoardPostComment.groupBy({
      by: ["teamId"],
      where: {
        ...PUBLISHED_COMMENT,
        teamId: { in: circleIds },
        postId: null,
        createdAt: { lte: request.cutoff },
        streamEntry: { isNot: null },
        chatArchiveMessage: { is: null },
      },
      _count: { _all: true },
    });
    const enabled = yield* Effect.filter(
      Array.dedupe(Array.map(circles, ({ orgId }) => orgId)),
      (organizationId) => memoryEnabled({ organizationId }),
    ).pipe(Effect.map(HashSet.fromIterable));
    const messagesByCircle = HashMap.fromIterable(
      Array.filterMap(counts, ({ teamId, _count }) =>
        Option.map(Option.fromNullable(teamId), (id) => [id, _count._all] as const),
      ),
    );

    return mediaPage({
      request,
      phases: 1,
      items: Array.map(circles, ({ id, orgId }) => {
        const messages = Option.getOrElse(HashMap.get(messagesByCircle, id), () => 0);
        const skipReason: Option.Option<string> = HashSet.has(enabled, orgId)
          ? Option.liftPredicate("no_unfiled_messages", () => messages === 0)
          : Option.some("feature_disabled");

        return {
          kind: "circle",
          id,
          workspaceIds: [orgId],
          attributes: {
            messages,
            ...Option.match(skipReason, {
              onNone: () => ({}),
              onSome: (reason) => ({ skipReason: reason }),
            }),
          },
        };
      }),
    });
  },
);
