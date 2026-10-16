import type { AttrsGenerator } from "./attrsShared.ts";
import type { FuzzRun } from "./run.ts";
import type { FuzzNode } from "./types.ts";
import { Array, Option, Predicate } from "effect";
import { DATA_ATTRS } from "./attrsData.ts";
import { INTERACTIVE_ATTRS } from "./attrsInteractive.ts";
import { LAYOUT_ATTRS } from "./attrsLayout.ts";
import { compact } from "./attrsShared.ts";
import { TABLE_ATTRS } from "./attrsTable.ts";

const ATTRS: { readonly [name: string]: AttrsGenerator } = {
  ...LAYOUT_ATTRS,
  ...DATA_ATTRS,
  ...TABLE_ATTRS,
  ...INTERACTIVE_ATTRS,
};

type Finish = (node: FuzzNode, run: FuzzRun) => FuzzNode;

const stringAttr = (node: FuzzNode, key: string) =>
  Option.liftPredicate(node.attrs?.[key], Predicate.isString);

const childValues = (node: FuzzNode) =>
  Array.filterMap(node.content ?? [], (child) => stringAttr(child, "value"));

const registerField =
  (values: (node: FuzzNode) => ReadonlyArray<string>): Finish =>
  (node, run) => {
    run.addField({ type: node.type, attrs: node.attrs ?? {}, values: values(node) });

    return node;
  };

const selectValues = (node: FuzzNode) =>
  Array.filterMap(
    Array.filter(Array.ensure(node.attrs?.options ?? []), Predicate.isRecord),
    (option) => Option.liftPredicate(option.value, Predicate.isString),
  );

const pickedChoices = (run: FuzzRun, node: FuzzNode, values: ReadonlyArray<string>) => {
  if (!run.rng.chance(0.4)) return undefined;
  if (node.attrs?.multiple !== true) return [run.rng.pick(values)];

  return run.rng.sample(values, run.rng.int(1, values.length));
};

const FINISH: { readonly [name: string]: Finish } = {
  uiSection: (node, run) => {
    const handle = node.attrs?.handle;

    if (Predicate.isString(handle)) run.addHandle(handle);

    return node;
  },
  uiChoiceGroup: (node, run) => {
    const values = childValues(node);
    const attrs = compact({ ...node.attrs, value: pickedChoices(run, node, values) });

    run.addField({ type: node.type, attrs, values });

    return { ...node, attrs };
  },
  uiSelect: registerField(selectValues),
  uiToggle: registerField(() => []),
  uiTextInput: registerField(() => []),
  uiDateTimePicker: registerField(() => []),
};

export const attrsFor = (name: string) => Option.fromNullable(ATTRS[name]);

export const finishNode = (node: FuzzNode, run: FuzzRun) =>
  Option.match(Option.fromNullable(FINISH[node.type]), {
    onNone: () => node,
    onSome: (finish) => finish(node, run),
  });
