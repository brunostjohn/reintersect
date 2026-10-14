import type { ExportScope, FeedContext } from "./types.ts";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect } from "effect";
import { loadOrgPeople } from "./people.ts";
import { queryIds } from "./scope.ts";

const fromOptedOutOrigin = (scope: ExportScope) => Prisma.sql`
  SELECT message."id"
  FROM "ConnectReplica" AS replica
  JOIN "ConnectObject" AS object ON object."id" = replica."objectId"
  JOIN "TeamConnectionPeer" AS origin ON origin."id" = object."originPeerId"
  JOIN "TeamMessageBoardPostComment" AS message ON message."id" = replica."commentId"
  JOIN "Team" AS circle ON circle."id" = message."teamId"
  WHERE circle."orgId" = ${scope.organizationId}
    AND origin."organizationId" = ANY(${scope.optOuts}::text[])
  UNION
  SELECT post."id"
  FROM "ConnectReplica" AS replica
  JOIN "ConnectObject" AS object ON object."id" = replica."objectId"
  JOIN "TeamConnectionPeer" AS origin ON origin."id" = object."originPeerId"
  JOIN "TeamMessageBoardPost" AS post ON post."id" = replica."postId"
  JOIN "Team" AS circle ON circle."id" = post."teamId"
  WHERE circle."orgId" = ${scope.organizationId}
    AND origin."organizationId" = ANY(${scope.optOuts}::text[])
  UNION
  SELECT message."id"
  FROM "TeamMessageBoardPostComment" AS message
  JOIN "Actor" AS author ON author."id" = message."authorId"
  JOIN "TeamConnectionPeer" AS peer ON peer."id" = author."sourcePeerId"
  JOIN "Team" AS circle ON circle."id" = message."teamId"
  WHERE circle."orgId" = ${scope.organizationId}
    AND peer."organizationId" = ANY(${scope.optOuts}::text[])
`;

export const loadGoneIds = Effect.fn("circleChat.export.loadGoneIds")(function* (
  scope: ExportScope,
) {
  const ids = yield* queryIds(Prisma.sql`
    SELECT gone."entityId" AS "id"
    FROM "StructuringTombstone" AS gone
    WHERE gone."organizationId" = ${scope.organizationId}
    UNION
    ${fromOptedOutOrigin(scope)}
  `);

  return new Set(ids);
});

export interface LoadFeedContextOptions {
  readonly scope: ExportScope;
  readonly secret: string;
}

export const loadFeedContext = Effect.fn("circleChat.export.loadFeedContext")(function* ({
  scope,
  secret,
}: LoadFeedContextOptions) {
  const people = yield* loadOrgPeople(scope.organizationId);
  const gone = yield* loadGoneIds(scope);

  return { secret, people, gone } satisfies FeedContext;
});
