import type { AppSpec, BlockSpec } from "#app/specTypes";
import type { CheckedApp } from "./types";
import { Array, Option, pipe, Record } from "effect";
import { errorFinding, warningFinding } from "./findings";

interface DuplicateRule {
  readonly code: string;
  readonly values: ReadonlyArray<string>;
  readonly message: (value: string) => string;
}

const WIDENED_HINT =
  "Names must be unique. TypeScript can't catch this when a name is built at runtime or typed as string.";

const duplicatesOf = (values: ReadonlyArray<string>) =>
  Array.dedupe(Array.filter(values, (value, index) => values.indexOf(value) !== index));

const duplicateFindings = ({ code, message, values }: DuplicateRule) =>
  Array.map(duplicatesOf(values), (value) =>
    errorFinding({ code, message: message(value), hint: WIDENED_HINT }),
  );

const blockRules = (block: BlockSpec): ReadonlyArray<DuplicateRule> => [
  {
    code: "action-name-duplicate",
    values: Array.map(Record.values(block.actions), ({ name }) => name),
    message: (name) =>
      `Block "${block.type}" has more than one action named "${name}". Reintersect tells actions apart by name.`,
  },
  {
    code: "section-duplicate",
    values: block.sections,
    message: (section) => `Block "${block.type}" declares the section "${section}" twice.`,
  },
  ...Array.map(
    Record.toEntries(block.inputs),
    ([input, choice]): DuplicateRule => ({
      code: "choice-value-duplicate",
      values: choice.options,
      message: (value) =>
        `Input "${input}" of block "${block.type}" lists the choice "${value}" twice.`,
    }),
  ),
];

const appRules = (spec: AppSpec): ReadonlyArray<DuplicateRule> => [
  {
    code: "block-type-duplicate",
    values: Array.map(spec.blocks, ({ type }) => type),
    message: (type) => `The block type "${type}" is added more than once.`,
  },
  {
    code: "reference-kind-duplicate",
    values: Array.map(spec.references, ({ kind }) => kind),
    message: (kind) => `The reference kind "${kind}" is added more than once.`,
  },
  {
    code: "message-action-duplicate",
    values: Array.map(spec.messageActions, ({ id }) => id),
    message: (id) => `The message action "${id}" is added more than once.`,
  },
  {
    code: "command-duplicate",
    values: Array.map(spec.commands ?? [], ({ name }) => name),
    message: (name) => `The command "/${name}" is added more than once.`,
  },
  ...Array.flatMap(spec.blocks, blockRules),
];

export const nameFindings = (spec: AppSpec) => Array.flatMap(appRules(spec), duplicateFindings);

export const exportFindings = (app: CheckedApp) =>
  pipe(
    Option.liftPredicate(app, ({ exportName }) => exportName === "default"),
    Option.map(({ entry }) =>
      warningFinding({
        code: "default-export",
        message: `${entry} exports the app as its default export.`,
        hint: "Use export const app = createReintersectApp(...). Reintersect tooling imports { app }.",
        file: entry,
      }),
    ),
    Option.toArray,
  );
