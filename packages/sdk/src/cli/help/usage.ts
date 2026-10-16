import type { CommandShape, FlagShape } from "./types";
import { CommandDescriptor, type Usage } from "@effect/cli";
import { Array, HashMap, Match, Option, Order, Record, String } from "effect";

export interface CommandTree {
  readonly root: CommandDescriptor.Command<unknown>;
  readonly groups: Record.ReadonlyRecord<string, CommandDescriptor.Command<unknown>>;
}

interface NamedUsage {
  readonly names: ReadonlyArray<string>;
  readonly value: Option.Option<string>;
  readonly optional: boolean;
}

const SHORT_NAMES_FIRST = Order.mapInput(Order.number, (name: string) => name.length);

const namedUsages = (usage: Usage.Usage, optional: boolean): ReadonlyArray<NamedUsage> =>
  Match.value(usage).pipe(
    Match.tagsExhaustive({
      Empty: () => [],
      Mixed: () => [],
      Named: ({ names, acceptedValues }) => [{ names, value: acceptedValues, optional }],
      Optional: (inner) => namedUsages(inner.usage, true),
      Repeated: (inner) => namedUsages(inner.usage, optional),
      Concat: ({ left, right }) => [
        ...namedUsages(left, optional),
        ...namedUsages(right, optional),
      ],
      Alternation: ({ left, right }) => [
        ...namedUsages(left, optional),
        ...namedUsages(right, optional),
      ],
    }),
  );

const flagOf = ({ names, value }: NamedUsage): Option.Option<FlagShape> =>
  Option.map(Array.findFirst(names, String.startsWith("--")), (long) => ({
    long: long.slice(2),
    names: Array.sort(names, SHORT_NAMES_FIRST),
    value,
  }));

const argumentOf = ({ names, optional }: NamedUsage) =>
  Option.map(Array.findFirst(names, String.startsWith("<")), (name) => ({
    name: name.slice(1, -1),
    optional,
  }));

interface ShapeSource {
  readonly path: ReadonlyArray<string>;
  readonly descriptor: CommandDescriptor.Command<unknown>;
  readonly children: ReadonlyArray<string>;
}

const shapeOf = ({ path, descriptor, children }: ShapeSource): CommandShape => {
  const named = Array.drop(namedUsages(CommandDescriptor.getUsage(descriptor), false), 1);

  return {
    path,
    flags: Array.filterMap(named, flagOf),
    arguments: Array.filterMap(named, argumentOf),
    children,
  };
};

const childrenOf = (descriptor: CommandDescriptor.Command<unknown>) =>
  Array.fromIterable(HashMap.entries(CommandDescriptor.getSubcommands(descriptor)));

const namesOf = (children: ReadonlyArray<readonly [string, unknown]>) =>
  Array.map(children, ([name]) => name);

export const pathKey = (path: ReadonlyArray<string>) => Array.join(path, " ");

export const shapesOf = (shapes: ReadonlyArray<CommandShape>) =>
  Record.fromEntries(Array.map(shapes, (shape) => [pathKey(shape.path), shape] as const));

export const commandShapes = ({ root, groups }: CommandTree) => {
  const children = childrenOf(root);
  const shapes = Array.flatMap(children, ([name, child]) =>
    Option.match(Record.get(groups, name), {
      onNone: () => [shapeOf({ path: [name], descriptor: child, children: [] })],
      onSome: (group) => {
        const leaves = childrenOf(group);

        return [
          shapeOf({ path: [name], descriptor: child, children: namesOf(leaves) }),
          ...Array.map(leaves, ([leaf, descriptor]) =>
            shapeOf({ path: [name, leaf], descriptor, children: [] }),
          ),
        ];
      },
    }),
  );

  return shapesOf([
    shapeOf({ path: [], descriptor: root, children: namesOf(children) }),
    ...shapes,
  ]);
};

export const commandShapeOf = (descriptor: CommandDescriptor.Command<unknown>) =>
  shapeOf({ path: [], descriptor, children: [] });

export type CommandShapes = ReturnType<typeof commandShapes>;
