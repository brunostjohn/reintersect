import type { MatchCircle } from "@reintersect/chat-import/matching";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { Array, Effect, HashMap, Option, pipe } from "effect";

export const MATCH_CIRCLES_MAX = 300;

const GENERAL_SLUG = "general";

const LIVE_PEER_STATUSES: ReadonlyArray<string> = ["invited", "active", "paused"];

const PRIOR_IMPORT_STATUSES = ["active", "completed"] as const;

type MatchImport = Pick<
  ChatImportRow,
  "id" | "organizationId" | "provider" | "sourceWorkspaceId" | "createdByMemberId"
>;

export const loadMatchCircles = Effect.fn("chatImport.matching.loadCircles")(function* (
  imported: MatchImport,
) {
  const db = yield* PrismaService;

  const workspaceId = Option.fromNullable(imported.sourceWorkspaceId);
  const readable = Option.match(Option.fromNullable(imported.createdByMemberId), {
    onNone: () => [{ visibility: "public" as const }],
    onSome: (memberId) => [
      { visibility: "public" as const },
      { teamMembers: { some: { memberId, disabled: false } } },
    ],
  });
  const teams = yield* db.team.findMany({
    where: {
      orgId: imported.organizationId,
      external: false,
      slug: { not: GENERAL_SLUG },
      OR: readable,
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: MATCH_CIRCLES_MAX,
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      kind: true,
      visibility: true,
      createdAt: true,
      teamMembers: { where: { disabled: false }, select: { memberId: true } },
      connectPeer: {
        select: {
          id: true,
          connection: {
            select: {
              peers: {
                select: {
                  id: true,
                  kind: true,
                  status: true,
                  chatChannelKind: true,
                  chatChannelId: true,
                  chatInstallation: { select: { externalWorkspaceId: true } },
                },
              },
            },
          },
        },
      },
      chatImportGroups: {
        where: {
          confirmed: true,
          importId: { not: imported.id },
          import: {
            provider: imported.provider,
            sourceWorkspaceId: Option.getOrElse(workspaceId, () => ""),
            status: { in: [...PRIOR_IMPORT_STATUSES] },
          },
        },
        select: {
          channels: { where: { decision: { not: "skip" } }, select: { sourceChannelId: true } },
        },
      },
    },
  });

  yield* Effect.annotateCurrentSpan({ "chat_import.matching.circles": teams.length });

  return Array.map(teams, (team): MatchCircle => {
    const peers = team.connectPeer?.connection?.peers ?? [];
    const connected = Array.filter(
      peers,
      (peer) =>
        peer.id !== team.connectPeer?.id &&
        peer.kind === imported.provider &&
        Array.contains(LIVE_PEER_STATUSES, peer.status) &&
        Option.contains(workspaceId, peer.chatInstallation?.externalWorkspaceId ?? ""),
    );

    return {
      teamId: team.id,
      name: team.name,
      slug: team.slug,
      description: team.description ?? "",
      kind: team.kind === "chat" && isChatCapableCircle(team) ? "chat" : "posts",
      visibility: team.visibility,
      memberIds: Array.map(team.teamMembers, ({ memberId }) => memberId),
      connectedChannelIds: Array.filterMap(connected, ({ chatChannelId }) =>
        Option.fromNullable(chatChannelId),
      ),
      previousImportChannelIds: Option.isSome(workspaceId)
        ? Array.dedupe(
            Array.flatMap(team.chatImportGroups, ({ channels }) =>
              Array.map(channels, ({ sourceChannelId }) => sourceChannelId),
            ),
          )
        : [],
      createdAtMs: team.createdAt.getTime(),
    };
  });
});

export const loadMatchedMembers = Effect.fn("chatImport.matching.loadMembers")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const people = yield* db.chatImportPerson.findMany({
    where: { importId, matchedMemberId: { not: null }, isBot: false, isDeleted: false },
    select: { sourceUserId: true, matchedMemberId: true },
  });

  return pipe(
    Array.filterMap(people, ({ sourceUserId, matchedMemberId }) =>
      Option.map(
        Option.fromNullable(matchedMemberId),
        (memberId) => [sourceUserId, memberId] as const,
      ),
    ),
    HashMap.fromIterable,
  );
});
