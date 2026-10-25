import type { Prisma } from "@reintersect/database";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { homeOrganizationId } from "@reintersect/effect/services/connect";
import { Array, Config, Effect, Option } from "effect";
import { ProspectsNotConfigured } from "./errors";

export const PROSPECT_CIRCLE_SELECT = {
  id: true,
  slug: true,
  name: true,
  emoji: true,
  visibility: true,
  createdAt: true,
  prospectCircle: {
    select: { email: true, domain: true, backfill: true, createdBy: true, updatedAt: true },
  },
  connectPeer: {
    select: {
      connection: {
        select: {
          peers: {
            where: { role: "peer", status: { in: [...CONNECT_LIVE_PEER_STATUSES] } },
            select: { displayName: true },
          },
        },
      },
    },
  },
} as const satisfies Prisma.TeamSelect;

export type ProspectCircleRow = Prisma.TeamGetPayload<{ select: typeof PROSPECT_CIRCLE_SELECT }>;

export const toProspectCircle = (row: ProspectCircleRow) => ({
  teamId: row.id,
  slug: row.slug,
  name: row.name,
  emoji: row.emoji,
  visibility: row.visibility,
  createdAt: row.createdAt,
  link: row.prospectCircle,
  connectedTo: Array.map(row.connectPeer?.connection.peers ?? [], ({ displayName }) => displayName),
});

export const homeOrganization = Config.option(homeOrganizationId).pipe(
  Effect.orDie,
  Effect.flatMap(
    Option.match({
      onNone: () =>
        new ProspectsNotConfigured({
          message: "Set REINTERSECT_HOME_ORGANIZATION_ID on the worker to manage prospect circles.",
        }),
      onSome: Effect.succeed,
    }),
  ),
);
