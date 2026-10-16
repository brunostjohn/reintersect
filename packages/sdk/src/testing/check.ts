import type { ActionTable, BlockTree, TreeIssues, TreeValidator } from "./types";
import { Array, Effect, Match, Option, Predicate, pipe, Schema } from "effect";
import { ReintersectTestTreeInvalidError } from "./errors";
import { structureIssues } from "./structure";
import { BlockTreeSchema } from "./wire";

export interface CheckTreeOptions {
  readonly actions?: ActionTable;
  readonly validator?: TreeValidator;
}

const TREE_ACTIONS = Symbol.for("@reintersect/sdk/testing/TreeActions");

const ActionTableSchema = Schema.Record({
  key: Schema.String,
  value: Schema.Struct({ name: Schema.String, args: Schema.optional(Schema.Unknown) }),
});

const RenderedCarrierSchema = Schema.Struct({ tree: Schema.Unknown, actions: ActionTableSchema });

const invalid = (issues: TreeIssues) =>
  new ReintersectTestTreeInvalidError({
    message: `The block tree is invalid:\n${Array.join(issues, "\n")}`,
    issues,
  });

const validatorIssues = (validator: TreeValidator, tree: BlockTree) =>
  Effect.suspend(() => {
    const result = validator(tree);

    return Match.value(result).pipe(
      Match.when(Effect.isEffect, (effect) => effect),
      Match.when(Predicate.isPromiseLike, (promise) => Effect.promise(async () => await promise)),
      Match.orElse((issues) => Effect.succeed(issues)),
    );
  });

const carried = (value: unknown) =>
  Option.match(Schema.decodeUnknownOption(RenderedCarrierSchema)(value), {
    onNone: () => ({ tree: value, actions: Option.none<ActionTable>() }),
    onSome: ({ actions, tree }) => ({ tree, actions: Option.some<ActionTable>(actions) }),
  });

const actionsCarriedBy = (tree: unknown) =>
  pipe(
    Option.liftPredicate(tree, Predicate.hasProperty(TREE_ACTIONS)),
    Option.flatMap((carrier) =>
      Schema.decodeUnknownOption(ActionTableSchema)(carrier[TREE_ACTIONS]),
    ),
  );

export const withActions = (tree: BlockTree, actions: ActionTable): BlockTree =>
  Object.defineProperty({ ...tree }, TREE_ACTIONS, { value: actions });

export const checkTree = (tree: BlockTree, actions?: ActionTable): TreeIssues =>
  structureIssues(
    tree,
    Option.orElse(Option.fromNullable(actions), () => actionsCarriedBy(tree)),
  );

export const expectTreeEffect = (value: unknown, options: CheckTreeOptions = {}) =>
  Effect.gen(function* () {
    const source = carried(value);
    const tree = yield* Schema.decodeUnknown(BlockTreeSchema)(source.tree).pipe(
      Effect.mapError(() => invalid(["Expected a block tree, a TestBlock or { tree, actions }"])),
    );
    const actions = pipe(
      Option.fromNullable(options.actions),
      Option.orElse(() => source.actions),
      Option.orElse(() => actionsCarriedBy(source.tree)),
    );

    const issues = [
      ...structureIssues(tree, actions),
      ...(options.validator === undefined ? [] : yield* validatorIssues(options.validator, tree)),
    ];

    if (Array.isNonEmptyReadonlyArray(issues)) return yield* invalid(issues);
    return tree;
  });
