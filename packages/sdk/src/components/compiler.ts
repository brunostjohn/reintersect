import type { CatalogCompiler } from "@reintersect/jsx/internal";
import type { ActionTable } from "./actionTable";
import { ReintersectDocumentInvalidStructureError } from "@reintersect/jsx";
import { errorFields } from "@reintersect/jsx/internal";
import { Array, Effect, Option, Predicate, pipe, Record } from "effect";
import { checkAudience, isInlineNode, normalizeContent } from "./contentRules";
import { BLOCK_ELEMENT } from "./element";
import { actionRefData } from "./handles";

const resolveValue = (table: ActionTable, value: unknown): Effect.Effect<unknown> =>
  Option.match(actionRefData(value), {
    onSome: (carrier) => {
      const { args, name } = carrier["~reintersect/action"];

      return Effect.map(table.refFor({ args, name }), (ref) => ({ ref }));
    },
    onNone: () => {
      if (globalThis.Array.isArray(value)) {
        return Effect.forEach(value, (item) => resolveValue(table, item));
      }
      if (Predicate.isRecord(value) && !(value instanceof Date)) return resolveRecord(table, value);
      return Effect.succeed(value);
    },
  });

const resolveRecord = (table: ActionTable, record: Readonly<Record<string, unknown>>) =>
  pipe(
    Record.toEntries(record),
    Array.filter(([, value]) => value !== undefined),
    Array.map(([key, value]) =>
      Effect.map(resolveValue(table, value), (resolved) => [key, resolved] as const),
    ),
    Effect.all,
    Effect.map(Record.fromEntries),
  );

const nestedBlock = (path: ReadonlyArray<string | number>) =>
  new ReintersectDocumentInvalidStructureError({
    ...errorFields("Blocks cannot be placed inside a block. Insert them as their own block.", path),
    constraint: "excluded-child",
    parent: "uiBlock",
  });

export const makeBlockCompiler = (table: ActionTable): CatalogCompiler => ({
  compile: ({ children, name, path, properties }) =>
    Effect.gen(function* () {
      if (name === BLOCK_ELEMENT) return yield* nestedBlock(path);

      const attrs = yield* resolveRecord(table, Predicate.isRecord(properties) ? properties : {});
      const content = yield* normalizeContent(name, children, path);

      yield* checkAudience(name, content, path);
      return {
        category: isInlineNode(name) ? "inline" : "block",
        node: {
          type: name,
          ...(Record.isEmptyRecord(attrs) ? {} : { attrs }),
          ...(Array.isEmptyReadonlyArray(content) ? {} : { content }),
        },
      } as const;
    }),
});
