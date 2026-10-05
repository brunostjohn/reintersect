import type { MemoryScope, MemorySubject } from "#schema/index";
import type { MemoryRelation, RetrievedMemory } from "./types";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Array as EffectArray, Option, pipe } from "effect";
import { currentRelationWhere, MEMORY_RELATION_SELECT, toMemoryRelation } from "./relations";
import { retrieveMemories } from "./retrieve";

const FIND_PEOPLE_LIMIT = 5;

const FIND_PEOPLE_RETRIEVAL_LIMIT = 24;

const FIND_PEOPLE_FACTS_PER_PERSON = 3;

const FIND_PEOPLE_RELATIONS_PER_PERSON = 4;

const PERSON_WORK_RELATIONS = ["owns", "works_on", "maintains"] as const;

export interface FoundPerson {
  readonly name: string;
  readonly memberId: string | null;
  readonly member: boolean;
  readonly facts: ReadonlyArray<RetrievedMemory>;
  readonly relations: ReadonlyArray<MemoryRelation>;
}

interface PersonEntityRow {
  readonly memoryId: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly memberId: string | null;
}

interface PersonGroup {
  readonly key: string;
  readonly name: string;
  readonly normalizedName: string;
  readonly memberId: string | null;
  readonly facts: ReadonlyArray<RetrievedMemory>;
}

const peopleOn = (fact: RetrievedMemory, rows: ReadonlyArray<PersonEntityRow>) => {
  const about = rows.length === 1 ? fact.aboutMemberId : null;

  return EffectArray.map(rows, (row) => {
    const memberId = row.memberId ?? about;

    return {
      key: memberId ?? row.normalizedName,
      name: row.name,
      normalizedName: row.normalizedName,
      memberId,
    };
  });
};

const addToGroup = (groups: ReadonlyArray<PersonGroup>, group: PersonGroup) =>
  Option.match(
    EffectArray.findFirstIndex(groups, (candidate) => candidate.key === group.key),
    {
      onNone: () => EffectArray.append(groups, group),
      onSome: (at) =>
        EffectArray.modify(groups, at, (found) => ({
          ...found,
          facts: EffectArray.appendAll(found.facts, group.facts),
        })),
    },
  );

export interface FindPeopleOptions {
  readonly excludeMemberIds?: string | ReadonlyArray<string>;
  readonly keywordOnly: boolean;
  readonly limit?: number;
  readonly scopes: ReadonlyArray<MemoryScope>;
  readonly subject: MemorySubject;
  readonly topic: string;
}

export const findPeople = Effect.fn("agentMemory.findPeople")(function* ({
  excludeMemberIds = [],
  keywordOnly,
  limit = FIND_PEOPLE_LIMIT,
  scopes,
  subject,
  topic,
}: FindPeopleOptions) {
  const db = yield* PrismaService;

  if (scopes.length === 0) return EffectArray.empty<FoundPerson>();

  const retrieved = yield* retrieveMemories({
    keywordOnly,
    limit: FIND_PEOPLE_RETRIEVAL_LIMIT,
    query: topic,
    scopes,
    subject,
  });
  const facts = EffectArray.filter(retrieved, ({ kind }) => kind !== "personal");

  if (facts.length === 0) return EffectArray.empty<FoundPerson>();

  const personRows = yield* db.agentMemoryEntity.findMany({
    where: {
      organizationId: subject.orgId,
      memoryId: { in: facts.map(({ id }) => id) },
      type: "person",
    },
    select: { memoryId: true, name: true, normalizedName: true, memberId: true },
  });
  const rowsByMemory = EffectArray.groupBy(personRows, ({ memoryId }) => memoryId);
  const excludedMemberIds = EffectArray.ensure(excludeMemberIds);
  const grouped = pipe(
    facts,
    EffectArray.reduce(EffectArray.empty<PersonGroup>(), (groups, fact) =>
      EffectArray.reduce(peopleOn(fact, rowsByMemory[fact.id] ?? []), groups, (current, person) =>
        addToGroup(current, { ...person, facts: [fact] }),
      ),
    ),
    EffectArray.filter(
      ({ memberId }) => memberId === null || !excludedMemberIds.includes(memberId),
    ),
    EffectArray.take(limit),
  );

  if (grouped.length === 0) return EffectArray.empty<FoundPerson>();

  const nowMillis = yield* Clock.currentTimeMillis;
  const relationRows = yield* db.agentMemoryRelation.findMany({
    where: {
      ...currentRelationWhere({ nowMillis, scopes, subject }),
      relation: { in: [...PERSON_WORK_RELATIONS] },
      subjectNormalized: { in: grouped.map(({ normalizedName }) => normalizedName) },
    },
    select: { ...MEMORY_RELATION_SELECT, subjectNormalized: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: grouped.length * FIND_PEOPLE_RELATIONS_PER_PERSON,
  });
  const relationsBySubject = EffectArray.groupBy(
    relationRows,
    ({ subjectNormalized }) => subjectNormalized,
  );

  yield* Effect.annotateCurrentSpan({
    "memory.find_people": grouped.length,
    "memory.find_people_facts": facts.length,
  });

  return EffectArray.map(
    grouped,
    ({ facts: found, memberId, name, normalizedName }): FoundPerson => ({
      name,
      memberId,
      member: memberId !== null,
      facts: EffectArray.take(found, FIND_PEOPLE_FACTS_PER_PERSON),
      relations: pipe(
        relationsBySubject[normalizedName] ?? [],
        EffectArray.filterMap(toMemoryRelation),
        EffectArray.take(FIND_PEOPLE_RELATIONS_PER_PERSON),
      ),
    }),
  );
});
