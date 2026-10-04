import type { Prisma } from "@reintersect/database";
import type { EchoCitation } from "./echoReads";
import {
  COUNTERPART_FACT_TAG,
  memorySourceLabel,
  memorySourcePermalink,
  TOLD_COUNTERPART_TAG,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { normalizedEmail } from "#calls/counterparts/plan";
import { counterpartEntityNames } from "#calls/debrief/counterpartReads";
import { debriefMemorySelect, debriefMemoryWhere } from "#calls/debrief/memoryRows";
import { companyEmailDomain } from "#calls/emailDomain";
import { EXTERNAL_EMAIL_ACTOR_SELECT, externalActorEmails } from "#calls/externalEmails";
import { STATED_RELATION, WAS_TOLD_RELATION } from "#memory/callMirrorProvenance";

const ROOM_FIGURE_LIMIT = 20;

const ROOM_TOLD_LIMIT = 40;

const ROOM_CONTACT_LIMIT = 5;

const NEWEST_FIRST = [{ createdAt: "desc" as const }, { id: "desc" as const }];

export interface RoomRelationshipKey {
  readonly callId: string;
  readonly organizationId: string;
  readonly teamId: string;
}

export interface RoomStatement {
  readonly memoryId: string;
  readonly text: string;
  readonly company: string | null;
  readonly person: string | null;
  readonly label: string | null;
  readonly citation: EchoCitation;
}

export interface RoomRelationship {
  readonly consistency: boolean;
  readonly figures: ReadonlyArray<RoomStatement>;
  readonly told: ReadonlyArray<RoomStatement>;
}

export const QUIET_ROOM: RoomRelationship = { consistency: false, figures: [], told: [] };

const roomSelect = (key: RoomRelationshipKey) =>
  ({
    ...debriefMemorySelect(key),
    relations: {
      where: { relation: { in: [STATED_RELATION, WAS_TOLD_RELATION] } },
      take: 1,
      select: { objectName: true },
    },
  }) satisfies Prisma.AgentMemorySelect;

type RoomMemoryRow = Prisma.AgentMemoryGetPayload<{ select: ReturnType<typeof roomSelect> }>;

const entityNamed = (row: RoomMemoryRow, type: "organisation" | "person") =>
  pipe(
    Array.findFirst(row.entities, (entity) => entity.type === type),
    Option.map(({ name }) => name),
    Option.getOrNull,
  );

const roomStatement = (row: RoomMemoryRow) =>
  Option.map(
    Array.head(row.provenance),
    (source): RoomStatement => ({
      memoryId: row.id,
      text: row.text,
      company: entityNamed(row, "organisation"),
      person: entityNamed(row, "person"),
      label: pipe(
        Array.head(row.relations),
        Option.map(({ objectName }) => objectName),
        Option.getOrNull,
      ),
      citation: {
        observedAt: source.observedAt,
        permalink: Option.getOrNull(memorySourcePermalink(source)),
        quote: source.quote,
        sourceLabel: memorySourceLabel(source),
      },
    }),
  );

const ROOM_CALL_SELECT = {
  organization: { select: { callConsistencyChecks: true } },
  invites: { where: { cancelledAt: null }, select: { email: true } },
  participants: {
    where: { kind: { in: ["guest", "external"] }, present: true },
    select: {
      guestEmail: true,
      invite: { select: { email: true } },
      actor: { select: EXTERNAL_EMAIL_ACTOR_SELECT },
    },
  },
} satisfies Prisma.CallSelect;

type RoomCallRow = Prisma.CallGetPayload<{ select: typeof ROOM_CALL_SELECT }>;

const roomEmails = Effect.fn("calls.live.roomRelationship.emails")(function* ({
  invites,
  participants,
}: RoomCallRow) {
  const externals = yield* externalActorEmails(
    Array.filterMap(participants, ({ actor }) => Option.fromNullable(actor)),
  );

  return pipe(
    [
      ...Array.map(invites, ({ email }) => email),
      ...Array.filterMap(participants, ({ guestEmail, invite }) =>
        Option.fromNullable(invite?.email ?? guestEmail),
      ),
      ...HashMap.values(externals),
    ],
    Array.map(normalizedEmail),
    Array.dedupe,
  );
});

interface RoomCounterpartsOptions {
  readonly teamId: string;
  readonly emails: ReadonlyArray<string>;
}

const roomCounterparts = Effect.fn("calls.live.roomRelationship.counterparts")(function* ({
  teamId,
  emails,
}: RoomCounterpartsOptions) {
  const db = yield* PrismaService;

  if (emails.length === 0) return [];

  const domains = pipe(emails, Array.filterMap(companyEmailDomain), Array.dedupe);

  return yield* db.callCounterpart.findMany({
    where: {
      teamId,
      OR: [
        { contacts: { some: { email: { in: [...emails] } } } },
        ...(domains.length === 0 ? [] : [{ domain: { in: domains } }]),
      ],
    },
    select: {
      name: true,
      normalizedName: true,
      contacts: {
        orderBy: [{ lastCallAt: "desc" }, { id: "desc" }],
        take: ROOM_CONTACT_LIMIT,
        select: { name: true, email: true },
      },
    },
  });
});

export const loadRoomRelationship = Effect.fn("calls.live.roomRelationship")(function* (
  key: RoomRelationshipKey,
) {
  const db = yield* PrismaService;

  const found = yield* db.call
    .findUnique({ where: { id: key.callId }, select: ROOM_CALL_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found)) return QUIET_ROOM;

  const consistency = found.value.organization.callConsistencyChecks;
  const emails = yield* roomEmails(found.value);
  const counterparts = yield* roomCounterparts({ teamId: key.teamId, emails });
  const names = counterpartEntityNames({ counterparts, summaryCounterpart: null, guestNames: [] });
  const circleWhere = { ...debriefMemoryWhere(key), ...AGENT_MEMORY_CURRENT_WHERE };
  const figures =
    names.length === 0
      ? []
      : yield* db.agentMemory.findMany({
          where: {
            ...circleWhere,
            tag: COUNTERPART_FACT_TAG,
            entities: { some: { normalizedName: { in: names } } },
            relations: { some: { relation: STATED_RELATION } },
          },
          orderBy: NEWEST_FIRST,
          take: ROOM_FIGURE_LIMIT,
          select: roomSelect(key),
        });
  const told = consistency
    ? yield* db.agentMemory.findMany({
        where: {
          ...circleWhere,
          tag: TOLD_COUNTERPART_TAG,
          ...(names.length === 0 ? {} : { entities: { none: { normalizedName: { in: names } } } }),
        },
        orderBy: NEWEST_FIRST,
        take: ROOM_TOLD_LIMIT,
        select: roomSelect(key),
      })
    : [];

  yield* Effect.annotateCurrentSpan({
    "calls.room.counterparts": counterparts.length,
    "calls.room.figures": figures.length,
    "calls.room.told": told.length,
  });

  return {
    consistency,
    figures: Array.filterMap(figures, roomStatement),
    told: Array.filterMap(told, roomStatement),
  } satisfies RoomRelationship;
});
