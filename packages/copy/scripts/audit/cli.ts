import type { AuditOptions } from "#audit/types";
import { Either } from "effect";

const DEFAULT_OPTIONS: AuditOptions = {
  json: undefined,
  frequency: false,
  verbose: false,
  roots: [],
};

const valueFor = (flag: string, value: string | undefined) =>
  value === undefined || value.startsWith("--")
    ? Either.left(`${flag} requires a path`)
    : Either.right(value);

export const parseArguments = (
  args: ReadonlyArray<string>,
  options: AuditOptions = DEFAULT_OPTIONS,
): Either.Either<AuditOptions, string> => {
  const [flag, value, ...rest] = args;

  switch (flag) {
    case undefined:
      return Either.right(options);
    case "--frequency":
      return parseArguments(args.slice(1), { ...options, frequency: true });
    case "--verbose":
      return parseArguments(args.slice(1), { ...options, verbose: true });
    case "--json":
      return Either.flatMap(valueFor(flag, value), (json) =>
        parseArguments(rest, { ...options, json }),
      );
    case "--root":
      return Either.flatMap(valueFor(flag, value), (root) =>
        parseArguments(rest, { ...options, roots: [...options.roots, root] }),
      );
    default:
      return Either.left(`unknown argument ${flag}`);
  }
};
