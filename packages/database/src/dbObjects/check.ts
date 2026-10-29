import type {
  DbIntrospection,
  DbObject,
  DbObjectFinding,
  DbObjectGroup,
  DbObjectKind,
  DbObjectProblem,
} from "./types.ts";
import { Option } from "effect";
import { allObjects, normaliseSql } from "./fingerprint.ts";

interface IntrospectedObject {
  readonly name: string;
  readonly definition: string;
  readonly enabled?: string;
}

type IntrospectedIndex = Record<DbObjectKind, ReadonlyMap<string, IntrospectedObject>>;

const indexByName = (rows: ReadonlyArray<IntrospectedObject>) =>
  new Map(rows.map((row) => [row.name, row]));

const indexIntrospection = (introspection: DbIntrospection): IntrospectedIndex => ({
  function: indexByName(introspection.functions),
  trigger: indexByName(introspection.triggers),
  check: indexByName(introspection.checks),
  partialIndex: indexByName(introspection.partialIndexes),
  publication: indexByName(introspection.publications),
});

const sameDefinition = (left: IntrospectedObject, right: Option.Option<IntrospectedObject>) =>
  Option.exists(right, (row) => normaliseSql(row.definition) === normaliseSql(left.definition));

interface ProblemsOptions {
  readonly object: DbObject;
  readonly reference: IntrospectedIndex;
  readonly live: IntrospectedIndex;
}

const problemsOf = ({ object, reference, live }: ProblemsOptions) =>
  Option.match(Option.fromNullable(live[object.kind].get(object.name)), {
    onNone: (): ReadonlyArray<DbObjectProblem> => ["missing"],
    onSome: (row): ReadonlyArray<DbObjectProblem> => [
      ...(row.enabled === undefined || row.enabled === "O" ? [] : ["disabled" as const]),
      ...(sameDefinition(row, Option.fromNullable(reference[object.kind].get(object.name)))
        ? []
        : ["stale" as const]),
    ],
  });

interface UnregisteredOptions {
  readonly kind: "function" | "trigger";
  readonly live: IntrospectedIndex;
  readonly registered: ReadonlyArray<DbObject>;
}

const unregisteredOf = ({ kind, live, registered }: UnregisteredOptions) => {
  const names = new Set(
    registered.filter((object) => object.kind === kind).map(({ name }) => name),
  );

  return [...live[kind].keys()]
    .filter((name) => !names.has(name))
    .map((name): DbObjectFinding => ({ kind, name, problem: "unregistered" }));
};

export interface DiffDbObjectsOptions {
  readonly expected: ReadonlyArray<DbObjectGroup>;
  readonly reference: DbIntrospection;
  readonly live: DbIntrospection;
}

export const diffDbObjects = ({ expected, reference, live }: DiffDbObjectsOptions) => {
  const registered = allObjects(expected);
  const referenceIndex = indexIntrospection(reference);
  const liveIndex = indexIntrospection(live);

  return [
    ...registered.flatMap((object) =>
      problemsOf({ object, reference: referenceIndex, live: liveIndex }).map(
        (problem): DbObjectFinding => ({ kind: object.kind, name: object.name, problem }),
      ),
    ),
    ...unregisteredOf({ kind: "function", live: liveIndex, registered }),
    ...unregisteredOf({ kind: "trigger", live: liveIndex, registered }),
  ];
};

export interface CheckAgainstReferenceOptions {
  readonly groups: ReadonlyArray<DbObjectGroup>;
  readonly reference: DbIntrospection;
  readonly live: DbIntrospection;
}

export const checkAgainstReference = ({ groups, reference, live }: CheckAgainstReferenceOptions) =>
  diffDbObjects({ expected: groups, reference, live });
