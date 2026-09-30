import type { DebriefCircle } from "./types";
import {
  COUNTERPART_FACT_TAG,
  COUNTERPART_PROMISE_TAG,
  normalizeEntityName,
  WITHOUT_COUNTERPART_TAGS_WHERE,
} from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import {
  DEBRIEF_CONTACT_LIMIT,
  DEBRIEF_COUNTERPART_LIMIT,
  DEBRIEF_EARLIER_CALL_LIMIT,
  DEBRIEF_FACT_LIMIT,
  DEBRIEF_OPEN_ITEM_LIMIT,
} from "./constants";
import { debriefMemorySelect, debriefMemoryWhere, toDebriefMemory } from "./memoryRows";

const NEWEST_FIRST = [{ createdAt: "desc" as const }, { id: "desc" as const }];

export interface LoadDebriefCounterpartsOptions {
  readonly teamId: string;
  readonly guestEmails: readonly string[];
  readonly summaryCounterpart: string | null;
}

const normalizedName = (name: string) =>
  Option.liftPredicate(normalizeEntityName(name), (value) => value.length > 0);

export const loadDebriefCounterparts = Effect.fn("call.debrief.counterparts")(function* ({
  teamId,
  guestEmails,
  summaryCounterpart,
}: LoadDebriefCounterpartsOptions) {
  const db = yield* PrismaService;

  const contacts =
    guestEmails.length === 0
      ? []
      : yield* db.callCounterpartContact.findMany({
          where: { teamId, email: { in: [...guestEmails] } },
          select: { counterpartId: true },
        });
  const counterpartIds = pipe(
    contacts,
    Array.filterMap(({ counterpartId }) => Option.fromNullable(counterpartId)),
    Array.dedupe,
  );
  const matches = [
    ...(counterpartIds.length === 0 ? [] : [{ id: { in: counterpartIds } }]),
    ...pipe(
      Option.flatMap(Option.fromNullable(summaryCounterpart), normalizedName),
      Option.match({ onNone: () => [], onSome: (name) => [{ normalizedName: name }] }),
    ),
  ];

  if (matches.length === 0) return [];

  return yield* db.callCounterpart.findMany({
    where: { teamId, OR: matches },
    orderBy: [{ lastCallAt: "desc" }, { id: "desc" }],
    take: DEBRIEF_COUNTERPART_LIMIT,
    select: {
      name: true,
      normalizedName: true,
      contacts: {
        orderBy: [{ lastCallAt: "desc" }, { id: "desc" }],
        take: DEBRIEF_CONTACT_LIMIT,
        select: { name: true, email: true },
      },
    },
  });
});

type DebriefCounterpartRow = Effect.Effect.Success<
  ReturnType<typeof loadDebriefCounterparts>
>[number];

export interface CounterpartEntityNamesOptions {
  readonly counterparts: readonly DebriefCounterpartRow[];
  readonly summaryCounterpart: string | null;
  readonly guestNames: readonly string[];
}

export const counterpartEntityNames = ({
  counterparts,
  summaryCounterpart,
  guestNames,
}: CounterpartEntityNamesOptions) =>
  pipe(
    [
      ...Array.flatMap(counterparts, (counterpart) => [
        counterpart.normalizedName,
        counterpart.name,
        ...Array.map(counterpart.contacts, ({ name }) => name),
      ]),
      ...Option.toArray(Option.fromNullable(summaryCounterpart)),
      ...guestNames,
    ],
    Array.filterMap(normalizedName),
    Array.dedupe,
  );

export interface LoadEarlierCounterpartCallsOptions {
  readonly teamId: string;
  readonly callId: string;
  readonly emails: readonly string[];
}

export const loadEarlierCounterpartCalls = Effect.fn("call.debrief.earlierCounterpartCalls")(
  function* ({ teamId, callId, emails }: LoadEarlierCounterpartCallsOptions) {
    const db = yield* PrismaService;

    if (emails.length === 0) return [];

    const anyEmail = { in: [...emails], mode: "insensitive" as const };
    const calls = yield* db.call.findMany({
      where: {
        teamId,
        id: { not: callId },
        status: "ended",
        OR: [
          { participants: { some: { kind: "guest", guestEmail: anyEmail } } },
          { invites: { some: { email: anyEmail } } },
        ],
      },
      orderBy: [{ startedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
      take: DEBRIEF_EARLIER_CALL_LIMIT,
      select: { id: true },
    });

    return Array.map(calls, ({ id }) => id);
  },
);

export interface LoadCounterpartMemoriesOptions extends DebriefCircle {
  readonly names: readonly string[];
  readonly earlierCallIds: readonly string[];
  readonly now: Date;
}

export const loadCounterpartMemories = Effect.fn("call.debrief.counterpartMemories")(function* ({
  names,
  earlierCallIds,
  now,
  ...circle
}: LoadCounterpartMemoriesOptions) {
  const db = yield* PrismaService;

  if (names.length === 0 && earlierCallIds.length === 0) return [];

  const aboutCounterpart = {
    OR: [
      { entities: { some: { normalizedName: { in: [...names] } } } },
      { provenance: { some: { callId: { in: [...earlierCallIds] } } } },
    ],
  };
  const base = debriefMemoryWhere(circle);
  const openNow = {
    ...AGENT_MEMORY_CURRENT_WHERE,
    keptAt: null,
    OR: [{ validUntil: null }, { validUntil: { gt: now } }],
  };
  const select = debriefMemorySelect(circle);

  const facts = yield* db.agentMemory.findMany({
    where: {
      ...base,
      tag: COUNTERPART_FACT_TAG,
      AND: [
        aboutCounterpart,
        { OR: [{ supersededAt: null }, { supersededById: { not: null }, retractedReason: null }] },
      ],
    },
    orderBy: NEWEST_FIRST,
    take: DEBRIEF_FACT_LIMIT,
    select,
  });
  const promises = yield* db.agentMemory.findMany({
    where: { ...base, ...openNow, tag: COUNTERPART_PROMISE_TAG, AND: [aboutCounterpart] },
    orderBy: NEWEST_FIRST,
    take: DEBRIEF_OPEN_ITEM_LIMIT,
    select,
  });
  const commitments = yield* db.agentMemory.findMany({
    where: {
      ...base,
      ...openNow,
      kind: "commitment",
      AND: [aboutCounterpart, WITHOUT_COUNTERPART_TAGS_WHERE],
    },
    orderBy: NEWEST_FIRST,
    take: DEBRIEF_OPEN_ITEM_LIMIT,
    select,
  });

  return [
    ...Array.filterMap(facts, toDebriefMemory("fact")),
    ...Array.filterMap(promises, toDebriefMemory("promise")),
    ...Array.filterMap(commitments, toDebriefMemory("commitment")),
  ];
});
