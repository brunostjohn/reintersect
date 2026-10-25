import type { MemoryEntityWrite, MemoryRelationWrite } from "#schema/operations";
import type { MemoryScopeKind } from "#schema/scope";
import type { MemoryValidationIssue, MemoryValidationPath } from "./invariants";
import type { MemoryResolutionContext } from "./resolve";
import type { MemoryEntityWire, MemoryRelationWire } from "./schemas";
import { Array, Either, Option, pipe } from "effect";
import {
  entityCharacterFold,
  MAX_ENTITIES_PER_MEMORY,
  MAX_RELATIONS_PER_MEMORY,
  normalizeEntityName,
  normalizeRelationName,
} from "#schema/entity";
import { resolveEntityAliases } from "./aliases";
import { memoryValidationIssue } from "./invariants";

interface CheckedEntity {
  readonly index: number;
  readonly entity: MemoryEntityWrite;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

const isWholeWordPrefix = (prefix: string, full: string) =>
  prefix.length > 0 && full.startsWith(`${prefix} `);

const namesTheSamePerson = (rosterName: string, entityName: string) =>
  rosterName === entityName ||
  isWholeWordPrefix(rosterName, entityName) ||
  isWholeWordPrefix(entityName, rosterName);

interface ResolveEntityMemberOptions {
  readonly context: MemoryResolutionContext;
  readonly wire: MemoryEntityWire;
  readonly index: number;
  readonly normalizedName: string;
  readonly path: MemoryValidationPath;
}

interface SourcePersonOptions {
  readonly context: MemoryResolutionContext;
  readonly wire: MemoryEntityWire;
  readonly normalizedName: string;
}

const knownPersons = (context: MemoryResolutionContext) => [
  ...Array.filterMap(context.source.people, ({ name, personId }) =>
    Option.map(Option.fromNullable(personId), (id) => ({ name, personId: id })),
  ),
  ...(context.source.identities.outsidePersons ?? []),
];

const sourcePerson = ({ context, wire, normalizedName }: SourcePersonOptions) =>
  pipe(
    Option.liftPredicate(wire, ({ type }) => type === "person"),
    Option.flatMap(() =>
      Array.findFirst(knownPersons(context), ({ name }) =>
        namesTheSamePerson(normalizeEntityName(name), normalizedName),
      ),
    ),
    Option.match({ onNone: () => ({}), onSome: ({ personId }) => ({ personId }) }),
  );

const resolveEntityMember = ({
  context,
  wire,
  index,
  normalizedName,
  path,
}: ResolveEntityMemberOptions): CheckedEntity => {
  const person = sourcePerson({ context, wire, normalizedName });
  const checked = (
    memberId: string | null,
    issues: ReadonlyArray<MemoryValidationIssue>,
  ): CheckedEntity => ({
    index,
    entity: { name: wire.name, normalizedName, type: wire.type, memberId, ...person, aliases: [] },
    issues,
  });

  return Option.match(Option.fromNullable(wire.memberHandle), {
    onNone: () => checked(null, []),
    onSome: (handle) =>
      pipe(
        Option.all({
          memberId: Option.fromNullable(context.memberIds.get(handle)),
          resolution: context.registry.resolve("member", handle),
        }),
        Option.filter(
          ({ resolution }) =>
            resolution.kind === "member" &&
            namesTheSamePerson(normalizeEntityName(resolution.person.name), normalizedName),
        ),
        Option.match({
          onNone: () =>
            checked(null, [
              memoryValidationIssue({
                code: "entity_member_mismatch",
                path: [...path, "memberHandle"],
                message: "An entity handle names the person the entity spells out",
              }),
            ]),
          onSome: ({ memberId }) => checked(memberId, []),
        }),
      ),
  });
};

const dedupeByName = (candidates: ReadonlyArray<CheckedEntity>) =>
  Array.reduce(candidates, Array.empty<CheckedEntity>(), (kept, candidate) =>
    Option.match(
      Array.findFirstIndex(
        kept,
        (entry) => entry.entity.normalizedName === candidate.entity.normalizedName,
      ),
      {
        onNone: () => Array.append(kept, candidate),
        onSome: (at) =>
          Array.modify(kept, at, (entry) =>
            entry.entity.memberId === null && candidate.entity.memberId !== null
              ? candidate
              : entry,
          ),
      },
    ),
  );

interface EntityResolution {
  readonly kept: ReadonlyArray<MemoryEntityWrite>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

interface AttachAliasesOptions {
  readonly checked: CheckedEntity;
  readonly path: MemoryValidationPath;
  readonly scopeKind: MemoryScopeKind;
  readonly sourceHaystack: string;
  readonly wire: MemoryEntityWire;
}

const attachAliases = ({
  checked,
  path,
  scopeKind,
  sourceHaystack,
  wire,
}: AttachAliasesOptions): CheckedEntity => {
  const resolved = resolveEntityAliases({
    aliases: wire.aliases,
    canonicalNormalized: checked.entity.normalizedName,
    path,
    scopeKind,
    sourceHaystack,
  });

  return {
    ...checked,
    entity: { ...checked.entity, aliases: resolved.aliases },
    issues: [...checked.issues, ...resolved.issues],
  };
};

const claimAliasesOnce = (candidates: ReadonlyArray<CheckedEntity>) =>
  Array.reduce(
    candidates,
    { kept: Array.empty<CheckedEntity>(), claimed: Array.empty<string>() },
    ({ kept, claimed }, candidate) => {
      const aliases = Array.filter(
        candidate.entity.aliases,
        (alias) =>
          !Array.contains(claimed, alias.normalized) &&
          alias.normalized !== candidate.entity.normalizedName,
      );

      return {
        kept: Array.append(kept, { ...candidate, entity: { ...candidate.entity, aliases } }),
        claimed: [...claimed, ...Array.map(aliases, ({ normalized }) => normalized)],
      };
    },
  ).kept;

interface ResolveEntitiesOptions {
  readonly context: MemoryResolutionContext;
  readonly entities: ReadonlyArray<MemoryEntityWire>;
  readonly path: MemoryValidationPath;
  readonly haystack: string;
  readonly scopeKind: MemoryScopeKind;
  readonly sourceHaystack: string;
}

const resolveEntities = ({
  context,
  entities,
  path,
  haystack,
  scopeKind,
  sourceHaystack,
}: ResolveEntitiesOptions): EntityResolution => {
  const [ungrounded, grounded] = Array.partitionMap(entities, (wire, index) => {
    const entityPath = [...path, "entities", index];
    const normalizedName = normalizeEntityName(wire.name);
    const member = resolveEntityMember({ context, wire, index, normalizedName, path: entityPath });
    const checked = attachAliases({
      checked: member,
      path: entityPath,
      scopeKind,
      sourceHaystack,
      wire,
    });

    return normalizedName.length > 0 &&
      (haystack.includes(normalizedName) || checked.entity.memberId !== null)
      ? Either.right(checked)
      : Either.left(
          memoryValidationIssue({
            code: "entity_name_not_in_text",
            path: [...entityPath, "name"],
            message: "An entity name is copied from the memory's own text",
          }),
        );
  });
  const deduped = claimAliasesOnce(dedupeByName(grounded));
  const kept = Array.take(deduped, MAX_ENTITIES_PER_MEMORY);

  return {
    kept: Array.map(kept, (checked) => checked.entity),
    issues: [
      ...ungrounded,
      ...Array.flatMap(kept, (checked) => checked.issues),
      ...Array.map(Array.drop(deduped, MAX_ENTITIES_PER_MEMORY), (checked) =>
        memoryValidationIssue({
          code: "entities_cap",
          path: [...path, "entities", checked.index],
          message: `A memory names at most ${MAX_ENTITIES_PER_MEMORY} entities`,
        }),
      ),
    ],
  };
};

interface RelationResolution {
  readonly kept: ReadonlyArray<MemoryRelationWrite>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

interface ResolveRelationsOptions {
  readonly relations: ReadonlyArray<MemoryRelationWire>;
  readonly entities: ReadonlyArray<MemoryEntityWrite>;
  readonly path: MemoryValidationPath;
}

interface CheckedRelation {
  readonly index: number;
  readonly relation: MemoryRelationWrite;
}

const relationTriple = ({ relation }: CheckedRelation) =>
  `${relation.subjectNormalized}|${relation.relation}|${relation.objectNormalized}`;

const resolveRelations = ({
  relations,
  entities,
  path,
}: ResolveRelationsOptions): RelationResolution => {
  const byName = new Map(Array.map(entities, (entity) => [entity.normalizedName, entity] as const));
  const [unknown, triples] = Array.partitionMap(relations, (wire, index) =>
    pipe(
      Option.all({
        subject: Option.fromNullable(byName.get(normalizeEntityName(wire.subject))),
        object: Option.fromNullable(byName.get(normalizeEntityName(wire.object))),
        relation: Option.liftPredicate(
          normalizeRelationName(wire.relation),
          (name) => name.length > 0,
        ),
      }),
      Option.map(
        ({ subject, object, relation }): CheckedRelation => ({
          index,
          relation: {
            subjectName: subject.name,
            subjectNormalized: subject.normalizedName,
            relation,
            objectName: object.name,
            objectNormalized: object.normalizedName,
          },
        }),
      ),
      Either.fromOption(() =>
        memoryValidationIssue({
          code: "relation_entity_unknown",
          path: [...path, "relations", index],
          message: "A relation links two of this memory's own entities by a named link",
        }),
      ),
    ),
  );
  const deduped = Array.dedupeWith(
    triples,
    (left, right) => relationTriple(left) === relationTriple(right),
  );

  return {
    kept: Array.map(Array.take(deduped, MAX_RELATIONS_PER_MEMORY), (checked) => checked.relation),
    issues: [
      ...unknown,
      ...Array.map(Array.drop(deduped, MAX_RELATIONS_PER_MEMORY), (checked) =>
        memoryValidationIssue({
          code: "relations_cap",
          path: [...path, "relations", checked.index],
          message: `A memory records at most ${MAX_RELATIONS_PER_MEMORY} relations`,
        }),
      ),
    ],
  };
};

export interface ResolvedMemoryGraph {
  readonly entities: ReadonlyArray<MemoryEntityWrite>;
  readonly relations: ReadonlyArray<MemoryRelationWrite>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

export interface ResolveMemoryGraphOptions {
  readonly context: MemoryResolutionContext;
  readonly entities: ReadonlyArray<MemoryEntityWire>;
  readonly relations: ReadonlyArray<MemoryRelationWire>;
  readonly path: MemoryValidationPath;
  readonly scopeKind: MemoryScopeKind;
  readonly sourceTexts: ReadonlyArray<string>;
  readonly text: string;
}

export const resolveMemoryGraph = ({
  context,
  entities,
  relations,
  path,
  scopeKind,
  sourceTexts,
  text,
}: ResolveMemoryGraphOptions): ResolvedMemoryGraph => {
  const resolvedEntities = resolveEntities({
    context,
    entities,
    path,
    haystack: entityCharacterFold(text),
    scopeKind,
    sourceHaystack: [text, ...sourceTexts].join("\n"),
  });
  const resolvedRelations = resolveRelations({
    relations,
    entities: resolvedEntities.kept,
    path,
  });

  return {
    entities: resolvedEntities.kept,
    relations: resolvedRelations.kept,
    issues: [...resolvedEntities.issues, ...resolvedRelations.issues],
  };
};
