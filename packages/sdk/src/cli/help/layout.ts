import type { BuiltInFlag, CommandShape, FlagHelp, FlagShape, HelpRow, HelpStyle } from "./types";
import { Array, Option, String } from "effect";

export interface TableOptions {
  readonly rows: ReadonlyArray<HelpRow>;
  readonly style: HelpStyle;
  readonly width?: number;
}

export interface SectionOptions {
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
  readonly style: HelpStyle;
}

export interface FlagRowsOptions {
  readonly shape: CommandShape;
  readonly flags: Readonly<Record<string, FlagHelp>>;
  readonly builtIns: ReadonlyArray<BuiltInFlag>;
}

export const INDENT = "  ";

const COLUMN_GAP = "    ";

const LONG_FLAG_INDENT = "    ";

const CHOICE_SEPARATOR = " | ";

export const isChoiceList = String.includes(CHOICE_SEPARATOR);

export const choicesOf = (accepted: string) => accepted.split(CHOICE_SEPARATOR);

export const widthOf = (rows: ReadonlyArray<HelpRow>) =>
  Math.max(0, ...Array.map(rows, ([left]) => left.length));

export const table = ({ rows, style, width = widthOf(rows) }: TableOptions) =>
  Array.map(rows, ([left, right]) =>
    right === ""
      ? `${INDENT}${style.accent(left)}`
      : `${INDENT}${style.accent(left.padEnd(width))}${COLUMN_GAP}${right}`,
  );

export const section = ({ title, lines, style }: SectionOptions) =>
  Array.isEmptyReadonlyArray(lines) ? [] : [style.heading(title.toUpperCase()), ...lines, ""];

export const orList = (values: ReadonlyArray<string>) =>
  Option.match(Array.last(values), {
    onNone: () => "",
    onSome: (last) =>
      values.length < 2 ? last : `${Array.join(Array.dropRight(values, 1), ", ")} or ${last}`,
  });

const valueLabel = ({ long, value }: FlagShape, flags: Readonly<Record<string, FlagHelp>>) =>
  Option.match(value, {
    onNone: () => "",
    onSome: (accepted) => ` ${flags[long]?.value ?? `<${Array.join(choicesOf(accepted), "|")}>`}`,
  });

export const flagRows = ({ shape, flags, builtIns }: FlagRowsOptions): ReadonlyArray<HelpRow> => {
  const entries = [
    ...Array.map(shape.flags, (flag) => ({
      names: flag.names,
      label: `${Array.join(flag.names, ", ")}${valueLabel(flag, flags)}`,
      description: flags[flag.long]?.description ?? "",
    })),
    ...Array.map(builtIns, ({ names, description }) => ({
      names,
      label: Array.join(names, ", "),
      description,
    })),
  ];
  const aligned = Array.some(entries, ({ names }) => names.length > 1);

  return Array.map(
    entries,
    ({ names, label, description }): HelpRow => [
      aligned && names.length === 1 ? `${LONG_FLAG_INDENT}${label}` : label,
      description,
    ],
  );
};

export const usageArguments = (shape: CommandShape) =>
  Array.map(shape.arguments, ({ name, optional }) => (optional ? `[${name}]` : `<${name}>`));
