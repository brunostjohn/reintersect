import { COUNTERPART_PROMISE_TAG, normalizeEntityName } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, pipe, String } from "effect";
import { companyEmailDomain } from "#calls/emailDomain";
import { normalizedEmail } from "./plan";

export const KEPT_PROMISE_LIMIT = 12;

const UNNAMED_GUEST = "guest";

export const guestEntityName = (guestName: string | null) =>
  pipe(
    Option.fromNullable(guestName),
    Option.map(normalizeEntityName),
    Option.filter((name) => String.isNonEmpty(name) && name !== UNNAMED_GUEST),
  );

export interface OpenCounterpartPromisesOptions {
  readonly excludeCallId: string;
  readonly names: ReadonlyArray<string>;
  readonly organizationId: string;
  readonly teamId: string;
}

export const openCounterpartPromises = Effect.fn("calls.counterparts.openPromises")(function* ({
  excludeCallId,
  names,
  organizationId,
  teamId,
}: OpenCounterpartPromisesOptions) {
  const db = yield* PrismaService;

  if (names.length === 0) return [];

  const now = new Date(yield* Clock.currentTimeMillis);

  return yield* db.agentMemory.findMany({
    where: {
      organizationId,
      scopeKind: "circle",
      teamId,
      kind: "commitment",
      tag: COUNTERPART_PROMISE_TAG,
      keptAt: null,
      ...AGENT_MEMORY_CURRENT_WHERE,
      entities: { some: { normalizedName: { in: [...names] } } },
      provenance: { none: { callId: excludeCallId } },
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: KEPT_PROMISE_LIMIT,
    select: { id: true, text: true },
  });
});

export interface SpeakerCounterpartNamesOptions {
  readonly participantId: string;
  readonly teamId: string;
}

export const speakerCounterpartNames = Effect.fn("calls.counterparts.speakerNames")(function* ({
  participantId,
  teamId,
}: SpeakerCounterpartNamesOptions) {
  const db = yield* PrismaService;

  const participant = yield* db.callParticipant
    .findUnique({
      where: { id: participantId },
      select: {
        kind: true,
        guestName: true,
        guestEmail: true,
        invite: { select: { email: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(participant) || participant.value.kind !== "guest") return [];

  const { guestEmail, guestName, invite } = participant.value;
  const email = Option.map(Option.fromNullable(invite?.email ?? guestEmail), normalizedEmail);
  const companies = yield* Option.match(email, {
    onNone: () => Effect.succeed(Array.empty<{ readonly normalizedName: string }>()),
    onSome: (address) =>
      db.callCounterpart.findMany({
        where: {
          teamId,
          OR: [
            { contacts: { some: { email: address } } },
            ...Option.toArray(Option.map(companyEmailDomain(address), (domain) => ({ domain }))),
          ],
        },
        select: { normalizedName: true },
      }),
  });

  return Array.dedupe([
    ...Array.map(companies, ({ normalizedName }) => normalizedName),
    ...Option.toArray(guestEntityName(guestName)),
  ]);
});
