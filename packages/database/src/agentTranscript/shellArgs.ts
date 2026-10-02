import type { ParsedShellArgs, ShellFlag } from "#agentTranscript/types";
import { Array, Option } from "effect";

interface ArgsScan {
  readonly parsed: ParsedShellArgs;
  readonly pending: string | undefined;
  readonly literal: boolean;
}

const EMPTY: ArgsScan = {
  parsed: { flags: [], positionals: [] },
  pending: undefined,
  literal: false,
};

const withFlag = (scan: ArgsScan, flag: ShellFlag): ArgsScan => ({
  ...scan,
  parsed: { ...scan.parsed, flags: [...scan.parsed.flags, flag] },
});

const withPositional = (scan: ArgsScan, arg: string): ArgsScan => ({
  ...scan,
  parsed: { ...scan.parsed, positionals: [...scan.parsed.positionals, arg] },
});

export const parseArgs = (args: ReadonlyArray<string>, valueFlags: ReadonlySet<string>) => {
  const longFlag = (scan: ArgsScan, arg: string): ArgsScan => {
    const [name = "", ...value] = arg.slice(2).split("=");
    const flag = `--${name}`;

    if (value.length > 0) return withFlag(scan, [flag, value.join("=")]);

    return valueFlags.has(flag) ? { ...scan, pending: flag } : withFlag(scan, [flag, undefined]);
  };

  const shortFlags = (scan: ArgsScan, arg: string): ArgsScan => {
    const letters = [...arg.slice(1)];
    const valueAt = letters.findIndex((letter) => valueFlags.has(`-${letter}`));
    const booleans = valueAt < 0 ? letters : letters.slice(0, valueAt);
    const flagged = Array.reduce(booleans, scan, (built, letter) =>
      withFlag(built, [`-${letter}`, undefined]),
    );

    if (valueAt < 0) return flagged;

    const name = `-${letters[valueAt] ?? ""}`;
    const attached = letters.slice(valueAt + 1).join("");

    return attached === "" ? { ...flagged, pending: name } : withFlag(flagged, [name, attached]);
  };

  const scanArg = (scan: ArgsScan, arg: string): ArgsScan => {
    if (scan.pending !== undefined) {
      return { ...withFlag(scan, [scan.pending, arg]), pending: undefined };
    }
    if (scan.literal || arg === "-" || !arg.startsWith("-")) return withPositional(scan, arg);
    if (arg === "--") return { ...scan, literal: true };

    return arg.startsWith("--") ? longFlag(scan, arg) : shortFlags(scan, arg);
  };

  const { parsed, pending } = Array.reduce(args, EMPTY, scanArg);

  return pending === undefined ? Option.some(parsed) : Option.none();
};

export const hasFlag = ({ flags }: ParsedShellArgs, names: ReadonlyArray<string>) =>
  flags.some(([name]) => names.includes(name));

export const flagValues = ({ flags }: ParsedShellArgs, names: ReadonlyArray<string>) =>
  Array.filterMap(flags, ([name, value]) =>
    names.includes(name) ? Option.fromNullable(value) : Option.none(),
  );
