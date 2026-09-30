import type { MemoryKind, MemoryScope, MemorySubject } from "#schema/index";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Clock, Effect, Array as EffectArray, HashMap, Option, pipe } from "effect";
import { parseScopeKey, scopeKey } from "#schema/index";
import { sameMemoryText } from "#store/contentHash";
import { WITHOUT_COUNTERPART_TAGS_WHERE } from "#store/counterpartTags";
import { WITHOUT_CALL_NOTES_WHERE } from "#store/rows";

export const MEMORY_PEOPLE_FACT_KINDS = [
  "profile",
  "commitment",
  "work_state",
  "decision",
  "knowledge",
] as const satisfies ReadonlyArray<MemoryKind>;

export const MEMORY_PEOPLE_FACTS_PER_PERSON = 2;

export interface PersonMemoryFact {
  readonly createdAt: Date;
  readonly id: string;
  readonly kind: MemoryKind;
  readonly scope: MemoryScope;
  readonly text: string;
}

export interface PersonMemoryFacts {
  readonly facts: ReadonlyArray<PersonMemoryFact>;
  readonly memberId: string;
  readonly name: string;
}

export interface PeopleFactsOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
}

interface PersonFactRow {
  readonly createdAt: Date;
  readonly id: string;
  readonly kind: MemoryKind;
  readonly scopeKey: string;
  readonly text: string;
}

const personFacts = (rows: ReadonlyArray<PersonFactRow>, organizationId: string) =>
  pipe(
    rows,
    EffectArray.dedupeWith(sameMemoryText),
    EffectArray.filterMap((row) =>
      pipe(
        parseScopeKey({ organizationId, scopeKey: row.scopeKey }),
        Option.map(
          (scope): PersonMemoryFact => ({
            createdAt: row.createdAt,
            id: row.id,
            kind: row.kind,
            scope,
            text: row.text,
          }),
        ),
      ),
    ),
  );

export const peopleFacts = Effect.fn("agentMemory.people.facts")(function* ({
  memberIds,
  scopes,
  subject,
}: PeopleFactsOptions) {
  const db = yield* PrismaService;

  const ids = EffectArray.dedupe(memberIds);
  const scopeKeys = pipe(
    scopes,
    EffectArray.filter(({ kind }) => kind === "circle" || kind === "workspace"),
    EffectArray.map(scopeKey),
    EffectArray.dedupe,
  );

  if (ids.length === 0 || scopeKeys.length === 0) return EffectArray.empty<PersonMemoryFacts>();

  const nowMillis = yield* Clock.currentTimeMillis;

  const [members, factRows] = yield* Effect.all(
    [
      db.member.findMany({
        where: { id: { in: [...ids] }, organizationId: subject.orgId },
        select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
      }),
      Effect.forEach(
        ids,
        (aboutMemberId) =>
          db.agentMemory.findMany({
            where: {
              ...AGENT_MEMORY_CURRENT_WHERE,
              organizationId: subject.orgId,
              scopeKey: { in: scopeKeys },
              kind: { in: [...MEMORY_PEOPLE_FACT_KINDS] },
              keptAt: null,
              aboutMemberId,
              AND: [
                agentMemoryAccessibleBy(subject),
                WITHOUT_CALL_NOTES_WHERE,
                WITHOUT_COUNTERPART_TAGS_WHERE,
                { OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMillis) } }] },
              ],
            },
            select: { id: true, kind: true, text: true, scopeKey: true, createdAt: true },
            orderBy: [{ salience: "asc" }, { createdAt: "desc" }],
            take: MEMORY_PEOPLE_FACTS_PER_PERSON,
          }),
        { concurrency: "unbounded" },
      ),
    ],
    { concurrency: "unbounded" },
  );
  const names = HashMap.fromIterable(
    members.map((member) => [member.id, userDisplayName(member.user)] as const),
  );

  return pipe(
    EffectArray.zip(ids, factRows),
    EffectArray.filterMap(([memberId, rows]) =>
      pipe(
        HashMap.get(names, memberId),
        Option.map(
          (name): PersonMemoryFacts => ({
            facts: personFacts(rows, subject.orgId),
            memberId,
            name,
          }),
        ),
      ),
    ),
    EffectArray.filter(({ facts }) => facts.length > 0),
  );
});
