import type { NotepadTurn } from "./types";
import { circleAgentReaderCircleWhere, type Prisma, PrismaService } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { Array, Effect, HashSet } from "effect";
import { connectedCircleIds } from "#services/connectedCircles";

type NoteAudienceOptions = Pick<NotepadTurn, "organizationId" | "circleId" | "connected">;

export const unexpiredNoteWhere = (asOf: Date): Prisma.CircleAgentNoteWhereInput => ({
  OR: [{ expiresAt: null }, { expiresAt: { gt: asOf } }],
});

export const activeNoteWhere = (asOf: Date): Prisma.CircleAgentNoteWhereInput => ({
  status: "active",
  ...unexpiredNoteWhere(asOf),
});

export const noteAudienceWhere = ({
  organizationId,
  circleId,
  connected,
}: NoteAudienceOptions): Prisma.CircleAgentNoteWhereInput => ({
  organizationId,
  OR: [
    { audience: "circle", teamId: circleId },
    ...(connected ? [] : [{ audience: "workspace" as const }]),
  ],
});

export const anchorCircleWhere = ({
  organizationId,
  circleId,
  connected,
}: NoteAudienceOptions): Prisma.TeamWhereInput =>
  connected
    ? { id: circleId, orgId: organizationId }
    : circleAgentReaderCircleWhere(
        circleAgentReader({ orgId: organizationId, grantCircleId: circleId }),
      );

export const watchedCircleWhere = (organizationId: string) =>
  circleAgentReaderCircleWhere(circleAgentReader({ orgId: organizationId }));

export interface AudienceAllPublicOptions {
  readonly organizationId: string;
  readonly circleIds: ReadonlyArray<string>;
}

export const audienceAllPublic = Effect.fn("circleAgent.notepad.audienceAllPublic")(function* ({
  organizationId,
  circleIds,
}: AudienceAllPublicOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(circleIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return false;

  const circles = yield* db.team.findMany({
    where: { id: { in: ids }, orgId: organizationId },
    select: { id: true, visibility: true, external: true },
  });
  const connected = yield* connectedCircleIds(ids);
  const allPublic =
    circles.length === ids.length &&
    Array.every(
      circles,
      ({ id, visibility, external }) =>
        visibility === "public" && !external && !HashSet.has(connected, id),
    );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.notepad_audience_size": ids.length,
    "circle_agent.notepad_audience_public": allPublic,
  });

  return allPublic;
});
