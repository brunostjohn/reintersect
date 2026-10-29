import type { DbFunction, DbObject, DbObjectGroup, DbPublication, DbTrigger } from "./types.ts";
import { Array, Match, Option, pipe } from "effect";
import { allObjects, fingerprintObject, inDependencyOrder, objectsOf } from "./fingerprint.ts";

const quote = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

const quoteList = (identifiers: ReadonlyArray<string>) => identifiers.map(quote).join(", ");

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

const dollarTag = (body: string) =>
  pipe(
    Array.makeBy(body.length + 2, (attempt) => `$fn${attempt === 0 ? "" : attempt}$`),
    Array.findFirst((tag) => !body.includes(tag)),
    Option.getOrElse(() => "$fn$"),
  );

const functionStatements = (fn: DbFunction) => {
  const tag = dollarTag(fn.body);
  const volatility = fn.volatility === undefined ? "" : ` ${fn.volatility}`;

  return [
    `CREATE OR REPLACE FUNCTION ${quote(fn.name)}(${fn.args}) RETURNS ${fn.returns} LANGUAGE ${fn.language}${volatility} AS ${tag}\n${fn.body.trim()}\n${tag};`,
  ];
};

const triggerEvent = (trigger: DbTrigger, event: DbTrigger["events"][number]) =>
  event === "UPDATE" && trigger.updateOf !== undefined && trigger.updateOf.length > 0
    ? `UPDATE OF ${quoteList(trigger.updateOf)}`
    : event;

const triggerStatements = (trigger: DbTrigger) => {
  const events = trigger.events.map((event) => triggerEvent(trigger, event)).join(" OR ");
  const when = trigger.when === undefined ? "" : ` WHEN (${trigger.when.trim()})`;

  return [
    `DROP TRIGGER IF EXISTS ${quote(trigger.name)} ON ${quote(trigger.table)};`,
    `CREATE TRIGGER ${quote(trigger.name)} ${trigger.timing} ${events} ON ${quote(trigger.table)} FOR EACH ${trigger.forEach}${when} EXECUTE FUNCTION ${quote(trigger.functionName)}();`,
  ];
};

const publicationStatements = (publication: DbPublication) => {
  const create = `BEGIN IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = ${literal(publication.name)}) THEN CREATE PUBLICATION ${quote(publication.name)}; END IF; END`;
  const tag = dollarTag(create);

  return [
    `DO ${tag} ${create} ${tag};`,
    `ALTER PUBLICATION ${quote(publication.name)} SET TABLE ${quoteList(publication.tables)};`,
  ];
};

export const renderStatements = (object: DbObject) =>
  Match.value(object).pipe(
    Match.discriminatorsExhaustive("kind")({
      function: functionStatements,
      trigger: triggerStatements,
      check: (check) => [
        `ALTER TABLE ${quote(check.table)} DROP CONSTRAINT IF EXISTS ${quote(check.name)};`,
        `ALTER TABLE ${quote(check.table)} ADD CONSTRAINT ${quote(check.name)} CHECK (${check.expression.trim()});`,
      ],
      partialIndex: (index) => [
        `DROP INDEX IF EXISTS ${quote(index.name)};`,
        `CREATE ${index.unique ? "UNIQUE " : ""}INDEX ${quote(index.name)} ON ${quote(index.table)} (${quoteList(index.columns)}) WHERE ${index.where.trim()};`,
      ],
      publication: publicationStatements,
    }),
  );

export const markerLine = (object: DbObject) =>
  `-- db-object ${object.name} sha256:${fingerprintObject(object)}`;

export const renderObject = (object: DbObject) =>
  [markerLine(object), ...renderStatements(object)].join("\n");

export const renderObjects = (objects: ReadonlyArray<DbObject>) =>
  inDependencyOrder(objects).map(renderObject).join("\n\n");

export const renderGroup = (group: DbObjectGroup) => renderObjects(objectsOf(group));

export const renderAll = (groups: ReadonlyArray<DbObjectGroup>) =>
  allObjects(groups).map(renderObject).join("\n\n");
